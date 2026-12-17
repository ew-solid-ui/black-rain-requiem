import { Button, Col, Flex, Modal, Row, Title, confirmDialog } from 'ew-solid-ui'
import type { GameSettings } from '../game/types'
import { ControlsGuide } from './ControlsGuide'
import { SettingsPanel } from './SettingsPanel'

interface PauseModalProps {
  open: boolean
  settings: GameSettings
  onSettingsChange: (patch: Partial<GameSettings>) => void
  onResume: () => void
  onRestart: () => void
  onMenu: () => void
}

export function PauseModal(props: PauseModalProps) {
  const confirmRestart = async () => {
    const confirmed = await confirmDialog({
      type: 'confirm',
      title: '重新开始行动',
      message: '当前对局进度将被重置，确定重新开始吗？',
      confirmText: '重新开始',
      cancelText: '继续当前对局',
      danger: true,
    })
    if (confirmed) props.onRestart()
  }

  const confirmMenu = async () => {
    const confirmed = await confirmDialog({
      type: 'confirm',
      title: '返回标题页',
      message: '当前对局将结束，未保存的战绩不会保留。确定返回标题吗？',
      confirmText: '返回标题',
      cancelText: '继续当前对局',
      danger: true,
    })
    if (confirmed) props.onMenu()
  }

  return (
    <Modal
      open={props.open}
      title="行动暂停"
      wide
      closeOnMask={false}
      closeOnEsc={false}
      showClose={false}
      onClose={() => props.onResume()}
      class="pause-modal"
      footer={
        <Flex wrap justify="end" gap={10} class="pause-footer">
          <Button variant="primary" onClick={() => props.onResume()}>
            继续行动
          </Button>
          <Button onClick={() => void confirmRestart()}>重新开始</Button>
          <Button onClick={() => void confirmMenu()}>返回标题</Button>
        </Flex>
      }
    >
      <Row gutter={[28, 12]} class="pause-grid">
        <Col span={5} xs={12} sm={12} md={5}>
          <Flex vertical class="pause-section">
            <Title level={4} class="pause-section-title">
              操作说明
            </Title>
            <ControlsGuide compact />
          </Flex>
        </Col>
        <Col span={7} xs={12} sm={12} md={7}>
          <Flex vertical class="pause-section">
            <Title level={4} class="pause-section-title">
              设置
            </Title>
            <SettingsPanel settings={props.settings} onChange={props.onSettingsChange} />
          </Flex>
        </Col>
      </Row>
    </Modal>
  )
}
