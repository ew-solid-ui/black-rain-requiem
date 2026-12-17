import { Show, createMemo, createSignal, onCleanup } from 'solid-js'
import { createStore } from 'solid-js/store'
import { Button, Canvas, ConfirmHost, Flex, Icon, Layout, Modal, Toasts, Tooltip, confirmDialog, toast, type CanvasContext } from 'ew-solid-ui'
import { createAssetProgress, createFullscreen, createWebGLSupport, useStorage } from 'ew-solid-ui/headless'
import { Game } from './game/Game'
import { loadZombieVault, subscribeVaultProgress } from './game/zombieModel'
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
  let canvasContext: CanvasContext | null = null
  let hitSeq = 0
  let msgSeq = 0
  let hitTimer = 0
  let msgTimer = 0

  const [hud, setHud] = createStore<HudState>({ ...INITIAL_HUD })
  const [heading, setHeading] = createSignal(0)
  const [hit, setHit] = createSignal<{ id: number; head: boolean } | null>(null)
  const [damageTick, setDamageTick] = createSignal(0)
  const [message, setMessage] = createSignal<{ id: number; text: string } | null>(null)
  const [stats, setStats] = createSignal<GameOverStats | null>(null)
  const [settingsOpen, setSettingsOpen] = createSignal(false)
  const [gameReady, setGameReady] = createSignal(false)
  const [loadError, setLoadError] = createSignal(false)
  const [decoding, setDecoding] = createSignal(false)
  const [webgl2Supported] = createSignal(createWebGLSupport().version === 2)
  const fullscreen = createFullscreen()
  const assets = createAssetProgress({ total: 1 })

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
      const type = text.includes('已满') || text.includes('没有医疗包') || text.includes('失败')
        ? 'warning'
        : text.includes('完成') || text.includes('已拾取')
          ? 'success'
          : 'info'
      toast[type](text, {
        duration: 2800,
        position: 'bottom',
        offset: 104,
        center: true,
        maxCount: 2,
      })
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
      toast.clear()
      setHit(null)
    },
    onPaused: () => undefined,
  }

  let cancelled = false
  let retryGeneration = 0

  const unsubscribeVaultProgress = subscribeVaultProgress((state) => {
    setDecoding(state.decoding)
    if (state.total) assets.track('district', state.loaded, state.total)
  })

  /** 原版模型库解码完成后再构建场景，避免首帧读取不到网格。 */
  const createGame = async () => {
    const ctx = canvasContext
    if (!ctx?.gl || game || cancelled) return
    const generation = retryGeneration
    setLoadError(false)
    try {
      await loadZombieVault()
      if (cancelled || game || generation !== retryGeneration) return
      assets.complete('district')
      game = new Game({
        canvas: ctx.canvas,
        context: ctx.gl as WebGL2RenderingContext,
        callbacks,
        settings: settings(),
        best: bestStore.value(),
      })
      game.setMuted(mutedStore.value())
      setGameReady(true)
    } catch (error) {
      if (cancelled || generation !== retryGeneration) return
      assets.fail('district', error)
      setLoadError(true)
      console.error('原版模型加载失败', error)
    }
  }

  const onCanvasCreated = (ctx: CanvasContext) => {
    if (!ctx.gl) {
      setLoadError(true)
      return
    }
    canvasContext = ctx
    void createGame()
  }

  const retryLoad = () => {
    retryGeneration += 1
    assets.reset()
    setLoadError(false)
    void createGame()
  }

  onCleanup(() => {
    cancelled = true
    unsubscribeVaultProgress()
    window.clearTimeout(hitTimer)
    window.clearTimeout(msgTimer)
    game?.dispose()
    game = null
    setGameReady(false)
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
        <TitleScreen
          best={bestStore.value()}
          version={VERSION}
          ready={gameReady()}
          loading={!gameReady() && !loadError()}
          progress={assets.progress()}
          decoding={decoding()}
          error={loadError() || !webgl2Supported()}
          errorLabel={webgl2Supported() ? '街区资源加载失败，请重试' : '当前浏览器或设备不支持 WebGL2，无法进入游戏'}
          retryLabel="重新加载"
          onDeploy={deploy}
          onRetry={retryLoad}
        />
      </Show>

      <Show when={hud.phase === 'playing' || hud.phase === 'paused'}>
        <Hud
          state={hud}
          heading={heading}
          hit={hit}
          damageTick={damageTick}
          message={message}
        />
      </Show>

      <Show when={hud.phase === 'playing' || hud.phase === 'menu'}>
        <Flex
          gap={8}
          class={hud.phase === 'playing' && hud.hudHidden ? 'top-bar top-bar--hidden' : 'top-bar'}
        >
          <Tooltip
            content={mutedStore.value() ? '开启声音' : '关闭声音'}
            placement="bottom"
            hostStyle={{ display: 'inline-flex' }}
          >
            <Button
              variant="ghost"
              size="sm"
              shape="circle"
              iconOnly
              class="top-bar-btn"
              aria-label={mutedStore.value() ? '开启声音' : '关闭声音'}
              onClick={toggleMute}
            >
              <Icon name={mutedStore.value() ? 'volume-x' : 'volume'} size="sm" />
            </Button>
          </Tooltip>
          <Tooltip
            content={fullscreen.isFullscreen() ? '退出全屏' : '进入全屏'}
            placement="bottom"
            hostStyle={{ display: 'inline-flex' }}
          >
            <Button
              variant="ghost"
              size="sm"
              shape="circle"
              iconOnly
              class="top-bar-btn"
              aria-label={fullscreen.isFullscreen() ? '退出全屏' : '进入全屏'}
              onClick={toggleFullscreen}
            >
              <Icon name={fullscreen.isFullscreen() ? 'fullscreen-exit' : 'fullscreen'} size="sm" />
            </Button>
          </Tooltip>
          <Show when={hud.phase === 'playing'}>
            <Tooltip content="暂停行动" kbd="Esc" placement="bottom" hostStyle={{ display: 'inline-flex' }}>
              <Button
                variant="ghost"
                size="sm"
                shape="circle"
                iconOnly
                class="top-bar-btn"
                aria-label="暂停行动"
                onClick={() => game?.pause()}
              >
                <Icon name="pause" size="sm" />
              </Button>
            </Tooltip>
          </Show>
          <Show when={hud.phase === 'menu'}>
            <Tooltip content="设置" placement="bottom" hostStyle={{ display: 'inline-flex' }}>
              <Button
                variant="ghost"
                size="sm"
                shape="circle"
                iconOnly
                class="top-bar-btn"
                aria-label="打开设置"
                onClick={() => setSettingsOpen(true)}
              >
                <Icon name="settings" size="sm" />
              </Button>
            </Tooltip>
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
      <Toasts class="game-toasts" options={{ showTypeIcon: false, pauseOnHover: false }} />
      <ConfirmHost />
    </Layout>
  )
}
