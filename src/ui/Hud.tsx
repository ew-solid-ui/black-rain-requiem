import { For, Show } from 'solid-js'
import { Flex, Kbd, Progress, Tag, Text } from 'ew-solid-ui'
import type { HudState } from '../game/types'
import { BulletIcon, CrossIcon, SkullIcon } from './Icons'

interface HudProps {
  state: HudState
  heading: () => number
  hit: () => { id: number; head: boolean } | null
  damageTick: () => number
  message: () => { id: number; text: string } | null
  toast: () => { id: number; text: string } | null
}

const PX_PER_DEG = 3.6
const CARDINALS: Record<number, string> = {
  0: '北',
  45: '东北',
  90: '东',
  135: '东南',
  180: '南',
  225: '西南',
  270: '西',
  315: '西北',
}

const COMPASS_TICKS = (() => {
  const list: Array<{ deg: number; label?: string }> = []
  for (let deg = -360; deg <= 720; deg += 15) {
    const norm = ((deg % 360) + 360) % 360
    list.push({ deg, label: norm % 45 === 0 ? CARDINALS[norm] : undefined })
  }
  return list
})()

function pad2(n: number) {
  return String(Math.max(0, n)).padStart(2, '0')
}

export function Hud(props: HudProps) {
  const healthCritical = () => props.state.health <= 30

  return (
    <Flex vertical class={props.state.hudHidden ? 'hud hud--hidden' : 'hud'}>
      {/* 左上：波次与感染者数量 */}
      <Flex vertical gap={10} class="hud-top-left">
        <Flex align="baseline" gap={10} class="hud-wave">
          <Text class="ui-inherit hud-wave-label">波次</Text>
          <Text class="ui-inherit hud-wave-num">
            {pad2(props.state.wave)}
          </Text>
        </Flex>
        <Flex align="center" gap={7} class="hud-infected">
          <SkullIcon size={15} class="hud-infected-icon" />
          <Text class="ui-inherit hud-infected-num">
            {props.state.enemiesLeft}
          </Text>
          <Text class="ui-inherit hud-infected-label">感染者</Text>
        </Flex>
      </Flex>

      {/* 顶部：罗盘 */}
      <Flex class="hud-compass" aria-hidden="true">
        <Flex
          class="compass-strip"
          style={{ transform: `translateX(${150 - (props.heading() + 360) * PX_PER_DEG}px)` }}
        >
          <For each={COMPASS_TICKS}>
            {(tick) => (
              <Flex
                class={tick.label ? 'compass-tick compass-tick--major' : 'compass-tick'}
                style={{ left: `${(tick.deg + 360) * PX_PER_DEG}px` }}
              >
                <Show when={tick.label}>
                  <Text class="ui-inherit compass-label">
                    {tick.label}
                  </Text>
                </Show>
                <Flex class="compass-mark" />
              </Flex>
            )}
          </For>
        </Flex>
        <Flex class="compass-center" />
        <Flex class="compass-fade compass-fade--left" />
        <Flex class="compass-fade compass-fade--right" />
      </Flex>

      {/* 左下：生命与治疗 */}
      <Flex vertical gap={10} class="hud-vitals">
        <Flex align="center" gap={10} class="vitals-row">
          <CrossIcon
            size={20}
            class={healthCritical() ? 'vitals-cross vitals-cross--critical' : 'vitals-cross'}
          />
          <Text
            class={
              healthCritical()
                ? 'ui-inherit vitals-num vitals-num--critical'
                : 'ui-inherit vitals-num'
            }
          >
            {props.state.health}
          </Text>
          <Progress
            percent={props.state.health}
            status={healthCritical() ? 'error' : 'normal'}
            size="md"
            showInfo={false}
            class={healthCritical() ? 'health-progress health-progress--critical' : 'health-progress'}
          />
        </Flex>
        <Flex align="center" gap={8} class="vitals-heal">
          <Kbd size="sm" keys={['Q']} />
          <Text class="ui-inherit heal-label">治疗</Text>
          <Text class="ui-inherit heal-count">
            × {props.state.heals}
          </Text>
        </Flex>
      </Flex>

      {/* 右下：弹药与武器 */}
      <Flex vertical align="end" gap={4} class="hud-ammo">
        <Flex align="baseline" gap={8} class="ammo-row">
          <BulletIcon size={18} class="ammo-icon" />
          <Text
            class={
              props.state.mag <= 6
                ? 'ui-inherit ammo-mag ammo-mag--low'
                : 'ui-inherit ammo-mag'
            }
          >
            {pad2(props.state.mag)}
          </Text>
          <Text class="ui-inherit ammo-sep">/</Text>
          <Text class="ui-inherit ammo-reserve">
            {props.state.reserve}
          </Text>
        </Flex>
        <Flex align="center" gap={6} class="weapon-name">
          <Text class="ui-inherit">VXR-30</Text>
          <Tag
            size="sm"
            variant="outlined"
            tone={props.state.reloading || props.state.healing ? 'warning' : 'default'}
            class="weapon-mode-tag"
          >
            {props.state.healing ? '治疗中…' : props.state.reloading ? '换弹中…' : '全自动'}
          </Tag>
        </Flex>
        <Text
          class={
            props.state.reloading || props.state.healing
              ? 'ui-inherit reload-bar reload-bar--active'
              : 'ui-inherit reload-bar'
          }
        >
          {props.state.healing ? `正在处理伤口 · ${props.state.healProgress}%` : '按 R 换弹'}
        </Text>
      </Flex>

      {/* 波次间歇提示 */}
      <Show when={props.state.intermission > 0}>
        <Flex align="center" class="hud-intermission">
          <Text class="ui-inherit">下一波将在</Text>
          <Text strong class="ui-inherit intermission-num">
            {props.state.intermission}
          </Text>
          <Text class="ui-inherit">秒后来袭</Text>
        </Flex>
      </Show>

      {/* 中央消息 */}
      <Show when={props.message()} keyed>
        {(m) => (
          <Text class="ui-inherit hud-message">
            {m.text}
          </Text>
        )}
      </Show>

      {/* 准星 */}
      <Flex
        class={
          props.state.reloading || props.state.healing
            ? 'crosshair crosshair--reloading'
            : 'crosshair'
        }
      >
        <Flex class="ch ch--t" />
        <Flex class="ch ch--b" />
        <Flex class="ch ch--l" />
        <Flex class="ch ch--r" />
        <Flex class="ch-dot" />
      </Flex>

      {/* 治疗进度 */}
      <Show when={props.state.healing}>
        <Flex vertical align="center" gap={7} class="heal-progress-panel">
          <Text class="ui-inherit heal-progress-label">
            治疗中 · {props.state.healProgress}%
          </Text>
          <Progress
            percent={props.state.healProgress}
            status="normal"
            size="sm"
            showInfo={false}
            class="heal-progress"
          />
        </Flex>
      </Show>

      {/* 命中反馈 */}
      <Show when={props.hit()} keyed>
        {(h) => (
          <Flex class={h.head ? 'hitmarker hitmarker--head' : 'hitmarker'}>
            <Flex class="hm hm--tl" />
            <Flex class="hm hm--tr" />
            <Flex class="hm hm--bl" />
            <Flex class="hm hm--br" />
          </Flex>
        )}
      </Show>

      {/* 受击泛红 */}
      <Show when={props.damageTick()} keyed>
        {(tick) => <Flex class="damage-vignette" data-tick={tick} />}
      </Show>

      {/* 低血量常驻红边 */}
      <Show when={healthCritical() && props.state.phase === 'playing'}>
        <Flex class="low-health" />
      </Show>

      {/* 拾取提示 */}
      <Show when={props.toast()} keyed>
        {(t) => (
          <Text class="ui-inherit hud-toast">
            {t.text}
          </Text>
        )}
      </Show>

      {/* HUD 隐藏时的恢复提示 */}
      <Show when={props.state.hudHidden}>
        <Flex align="center" gap={8} class="hud-restore-hint">
          <Kbd size="sm" keys={['H']} />
          <Text class="ui-inherit">恢复界面显示</Text>
        </Flex>
      </Show>
    </Flex>
  )
}
