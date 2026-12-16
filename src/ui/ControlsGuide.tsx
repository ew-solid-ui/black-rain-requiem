import { For } from 'solid-js'
import { Col, Flex, Kbd, Row, Text } from 'ew-solid-ui'

const CONTROLS: Array<{ keys: string[]; label: string }> = [
  { keys: ['W', 'A', 'S', 'D'], label: '移动' },
  { keys: ['鼠标'], label: '控制视角' },
  { keys: ['左键'], label: '射击' },
  { keys: ['右键'], label: '瞄准' },
  { keys: ['R'], label: '换弹' },
  { keys: ['Shift'], label: '冲刺' },
  { keys: ['C'], label: '下蹲' },
  { keys: ['空格'], label: '跳跃' },
  { keys: ['V'], label: '推搡' },
  { keys: ['Q'], label: '治疗' },
  { keys: ['F'], label: '手电筒' },
  { keys: ['H'], label: '隐藏界面' },
  { keys: ['Esc'], label: '暂停' },
]

export function ControlsGuide(props: { compact?: boolean }) {
  return (
    <Row
      gutter={[14, 9]}
      class={props.compact ? 'controls-guide controls-guide--compact' : 'controls-guide'}
    >
      <For each={CONTROLS}>
        {(item) => (
          <Col span={props.compact ? 12 : 6}>
            <Flex align="center" justify="between" gap={12} class="control-item">
              <Flex align="center" wrap gap={4} class="control-keys">
                <Kbd size="sm" keys={item.keys} />
              </Flex>
              <Text class="ui-inherit control-label">
                {item.label}
              </Text>
            </Flex>
          </Col>
        )}
      </For>
    </Row>
  )
}
