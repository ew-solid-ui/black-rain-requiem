import type { JSX } from 'solid-js'
import { Icon, registerIcon, type IconPart } from 'ew-solid-ui'

/* 游戏业务图标注册到 ew-solid-ui 图标注册表，统一由组件库的 Icon 渲染 */
const SKULL_PATHS: IconPart[] = [
  'M12 3a8 8 0 0 0-8 8c0 2.7 1.3 4.9 3.4 6.2V20a1 1 0 0 0 1 1h7.2a1 1 0 0 0 1-1v-2.8C18.7 15.9 20 13.7 20 11a8 8 0 0 0-8-8Z',
  { tag: 'circle', cx: 9, cy: 11.5, r: 1.4, fill: 'currentColor', stroke: 'none' },
  { tag: 'circle', cx: 15, cy: 11.5, r: 1.4, fill: 'currentColor', stroke: 'none' },
  'M10.5 17.5v1.5',
  'M13.5 17.5v1.5',
]

const MEDKIT_PATHS: IconPart[] = [
  { tag: 'path', d: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3Z', fill: 'currentColor', stroke: 'none' },
]

const BULLET_PATHS: IconPart[] = [
  'M8 21V9l2.2-4.4a2 2 0 0 1 3.6 0L16 9v12',
  'M8 13h8',
  'M6.5 21h11',
]

const WAVE_PATHS: IconPart[] = [
  'M12 3 4.5 6v5.2c0 4.4 3.1 8.2 7.5 9.8 4.4-1.6 7.5-5.4 7.5-9.8V6L12 3Z',
  'M12 8v8',
  'M8.5 12h7',
]

registerIcon('game-skull', SKULL_PATHS)
registerIcon('game-medkit', MEDKIT_PATHS)
registerIcon('game-bullet', BULLET_PATHS)
registerIcon('game-wave', WAVE_PATHS)

interface IconProps {
  size?: number
  class?: string
}

/** 骷髅图标（感染者数量） */
export function SkullIcon(props: IconProps): JSX.Element {
  return <Icon name="game-skull" size={props.size ?? 16} class={props.class} />
}

/** 医疗十字 */
export function CrossIcon(props: IconProps): JSX.Element {
  return <Icon name="game-medkit" size={props.size ?? 18} class={props.class} />
}

/** 子弹图标 */
export function BulletIcon(props: IconProps): JSX.Element {
  return <Icon name="game-bullet" size={props.size ?? 18} class={props.class} />
}

/** 盾牌/波次徽标 */
export function WaveIcon(props: IconProps): JSX.Element {
  return <Icon name="game-wave" size={props.size ?? 18} class={props.class} />
}
