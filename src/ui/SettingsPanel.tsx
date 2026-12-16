import { ControlPanel, type ControlPanelRow, type ControlPanelValue } from 'ew-solid-ui'
import type { GameSettings, QualityLevel } from '../game/types'

const QUALITY_OPTIONS: Array<{ label: string; value: string }> = [
  { label: '自适应（推荐）', value: 'adaptive' },
  { label: '极致', value: 'ultra' },
  { label: '高', value: 'high' },
  { label: '性能', value: 'performance' },
]

const SCHEMA: ControlPanelRow[] = [
  {
    type: 'range',
    key: 'sensitivity',
    label: '视角灵敏度',
    min: 10,
    max: 100,
    step: 1,
    labelWidth: 120,
    controlWidth: '1fr',
  },
  {
    type: 'select',
    key: 'quality',
    label: '渲染质量',
    options: QUALITY_OPTIONS,
    labelWidth: 120,
    controlWidth: '1fr',
  },
  {
    type: 'range',
    key: 'volume',
    label: '主音量',
    min: 0,
    max: 100,
    step: 1,
    labelWidth: 120,
    controlWidth: '1fr',
  },
  {
    type: 'toggle',
    key: 'reducedLightning',
    label: '减少闪电',
    description: '降低夜间闪电的频率与亮度',
    labelWidth: 170,
    controlWidth: '1fr',
  },
]

interface SettingsPanelProps {
  settings: GameSettings
  onChange: (patch: Partial<GameSettings>) => void
}

export function SettingsPanel(props: SettingsPanelProps) {
  const values = (): Record<string, ControlPanelValue> => ({
    sensitivity: props.settings.sensitivity,
    quality: props.settings.quality,
    volume: props.settings.volume,
    reducedLightning: props.settings.reducedLightning,
  })

  const handleChange = (key: string, value: ControlPanelValue) => {
    if (key === 'sensitivity' || key === 'volume') {
      props.onChange({ [key]: Number(value) })
    } else if (key === 'quality') {
      props.onChange({ quality: value as QualityLevel })
    } else if (key === 'reducedLightning') {
      props.onChange({ reducedLightning: Boolean(value) })
    }
  }

  return <ControlPanel schema={SCHEMA} values={values()} onChange={handleChange} class="settings-panel" />
}
