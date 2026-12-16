import { Show, createMemo, createSignal, onCleanup } from 'solid-js'
import { createStore } from 'solid-js/store'
import { Button, Canvas, Flex, Icon, Layout, Modal, type CanvasContext } from 'ew-solid-ui'
import { createFullscreen, useStorage } from 'ew-solid-ui/headless'
import { Game } from './game/Game'
import { loadZombieVault } from './game/zombieModel'
import {
  DEFAULT_SETTINGS,
  INITIAL_HUD,
  type GameCallbacks,
  type GameOverStats,
  type GameSettings,
  type HudState,
} from './game/types'
import { TitleScreen } from './ui/TitleScreen'
import { Hud } from './ui/Hud'
import { PauseModal } from './ui/PauseModal'
import { GameOverScreen } from './ui/GameOverScreen'
import { SettingsPanel } from './ui/SettingsPanel'

const VERSION = 'v0.0.1'

export function App() {
  let game: Game | null = null
  let hitSeq = 0
  let msgSeq = 0
  let toastSeq = 0
  let hitTimer = 0
  let msgTimer = 0
  let toastTimer = 0

  const [hud, setHud] = createStore<HudState>({ ...INITIAL_HUD })
  const [heading, setHeading] = createSignal(0)
  const [hit, setHit] = createSignal<{ id: number; head: boolean } | null>(null)
  const [damageTick, setDamageTick] = createSignal(0)
  const [message, setMessage] = createSignal<{ id: number; text: string } | null>(null)
  const [toast, setToast] = createSignal<{ id: number; text: string } | null>(null)
  const [stats, setStats] = createSignal<GameOverStats | null>(null)
  const [settingsOpen, setSettingsOpen] = createSignal(false)
  const fullscreen = createFullscreen()

  const settingsStore = useStorage<GameSettings>('black-rain:settings', DEFAULT_SETTINGS)
  const bestStore = useStorage<number>('black-rain:best', 0)
  const mutedStore = useStorage<boolean>('black-rain:muted', false)

  const settings = createMemo<GameSettings>(() => ({ ...DEFAULT_SETTINGS, ...settingsStore.value() }))

  const callbacks: GameCallbacks = {
    onState: (patch) => setHud(patch),
    onCompass: (deg) => setHeading(deg),
    onHitMarker: (head: boolean) => {
      window.clearTimeout(hitTimer)
      setHit({ id: ++hitSeq, head })
      hitTimer = window.setTimeout(() => setHit(null), 150)
    },
    onDamaged: () => setDamageTick((v) => v + 1),
    onToast: (text: string) => {
      window.clearTimeout(toastTimer)
      setToast({ id: ++toastSeq, text })
      toastTimer = window.setTimeout(() => setToast(null), 2800)
    },
    onMessage: (text: string) => {
      window.clearTimeout(msgTimer)
      setMessage({ id: ++msgSeq, text })
      msgTimer = window.setTimeout(() => setMessage(null), 3400)
    },
    onGameOver: (s: GameOverStats) => {
      setStats(s)
      if (s.newBest) bestStore.setValue(s.score)
      setMessage(null)
      setToast(null)
      setHit(null)
    },
    onPaused: () => undefined,
  }

  let cancelled = false

  /** 原版模型库解码完成后再构建场景，避免首帧读取不到网格。 */
  const onCanvasCreated = async (ctx: CanvasContext) => {
    if (game || !ctx.gl) return
    try {
      await loadZombieVault()
      if (cancelled || game) return
      game = new Game({
        canvas: ctx.canvas,
        context: ctx.gl as WebGL2RenderingContext,
        callbacks,
        settings: settings(),
        best: bestStore.value(),
      })
      game.setMuted(mutedStore.value())
    } catch (error) {
      console.error('原版模型加载失败', error)
    }
  }

  onCleanup(() => {
    cancelled = true
    window.clearTimeout(hitTimer)
    window.clearTimeout(msgTimer)
    window.clearTimeout(toastTimer)
    game?.dispose()
    game = null
  })

  const applySettings = (patch: Partial<GameSettings>) => {
    const next = { ...settings(), ...patch }
    settingsStore.setValue(next)
    game?.applySettings(next)
  }

  const toggleMute = () => {
    const next = !mutedStore.value()
    mutedStore.setValue(next)
    game?.setMuted(next)
  }

  const toggleFullscreen = () => {
    // 某些浏览器或嵌入环境不允许全屏，静默忽略
    fullscreen.toggle().catch(() => undefined)
  }

  const deploy = () => {
    setStats(null)
    setSettingsOpen(false)
    game?.startGame()
  }

  return (
    <Layout class="app-root">
      <Canvas
        class="game-canvas"
        role="application"
        ariaLabel="黑雨：安魂曲 3D 游戏画面"
        contextType="webgl2"
        contextAttributes={{ antialias: true, powerPreference: 'high-performance' }}
        bufferMode="external"
        onCreated={onCanvasCreated}
      />

      <Show when={hud.phase === 'menu'}>
        <TitleScreen best={bestStore.value()} version={VERSION} onDeploy={deploy} />
      </Show>

      <Show when={hud.phase === 'playing' || hud.phase === 'paused'}>
        <Hud
          state={hud}
          heading={heading}
          hit={hit}
          damageTick={damageTick}
          message={message}
          toast={toast}
        />
      </Show>

      <Show when={hud.phase === 'playing' || hud.phase === 'menu'}>
        <Flex
          gap={8}
          class={hud.phase === 'playing' && hud.hudHidden ? 'top-bar top-bar--hidden' : 'top-bar'}
        >
          <Button
            variant="ghost"
            size="sm"
            shape="circle"
            iconOnly
            class="top-bar-btn"
            aria-label={mutedStore.value() ? '开启声音' : '关闭声音'}
            title={mutedStore.value() ? '开启声音' : '关闭声音'}
            onClick={toggleMute}
          >
            <Icon name={mutedStore.value() ? 'volume-x' : 'volume'} size="sm" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            shape="circle"
            iconOnly
            class="top-bar-btn"
            aria-label={fullscreen.isFullscreen() ? '退出全屏' : '进入全屏'}
            title={fullscreen.isFullscreen() ? '退出全屏' : '进入全屏'}
            onClick={toggleFullscreen}
          >
            <Icon name={fullscreen.isFullscreen() ? 'fullscreen-exit' : 'fullscreen'} size="sm" />
          </Button>
          <Show when={hud.phase === 'playing'}>
            <Button
              variant="ghost"
              size="sm"
              shape="circle"
              iconOnly
              class="top-bar-btn"
              aria-label="暂停行动"
              title="暂停行动（Esc）"
              onClick={() => game?.pause()}
            >
              <Icon name="pause" size="sm" />
            </Button>
          </Show>
          <Show when={hud.phase === 'menu'}>
            <Button
              variant="ghost"
              size="sm"
              shape="circle"
              iconOnly
              class="top-bar-btn"
              aria-label="打开设置"
              title="设置"
              onClick={() => setSettingsOpen(true)}
            >
              <Icon name="settings" size="sm" />
            </Button>
          </Show>
        </Flex>
      </Show>

      <PauseModal
        open={hud.phase === 'paused'}
        settings={settings()}
        onSettingsChange={applySettings}
        onResume={() => game?.resume()}
        onRestart={() => {
          setStats(null)
          game?.startGame()
        }}
        onMenu={() => {
          setStats(null)
          game?.toMenu()
        }}
      />

      <Modal
        open={settingsOpen()}
        title="设置"
        onClose={() => setSettingsOpen(false)}
        class="settings-modal"
        footer={
          <Button variant="primary" onClick={() => setSettingsOpen(false)}>
            完成
          </Button>
        }
      >
        <SettingsPanel settings={settings()} onChange={applySettings} />
      </Modal>

      <Show when={hud.phase === 'gameover' && stats()}>
        <GameOverScreen
          stats={stats()!}
          onRetry={() => {
            setStats(null)
            game?.startGame()
          }}
          onMenu={() => {
            setStats(null)
            game?.toMenu()
          }}
        />
      </Show>
    </Layout>
  )
}
