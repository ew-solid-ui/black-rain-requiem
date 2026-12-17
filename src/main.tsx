import { render } from 'solid-js/web'

// ew-solid-ui 设计令牌与主题底座
import 'ew-solid-ui/styles/tokens.css'
import 'ew-solid-ui/styles/themes.css'

// 按需引入用到的组件样式
import 'ew-solid-ui/components/button.css'
import 'ew-solid-ui/components/canvas.css'
import 'ew-solid-ui/components/card.css'
import 'ew-solid-ui/components/control-panel.css'
import 'ew-solid-ui/components/confirm.css'
import 'ew-solid-ui/components/flex.css'
import 'ew-solid-ui/components/grid.css'
import 'ew-solid-ui/components/icon.css'
import 'ew-solid-ui/components/kbd.css'
import 'ew-solid-ui/components/layout.css'
import 'ew-solid-ui/components/list.css'
import 'ew-solid-ui/components/loading-overlay.css'
import 'ew-solid-ui/components/modal.css'
import 'ew-solid-ui/components/progress.css'
import 'ew-solid-ui/components/select.css'
import 'ew-solid-ui/components/slider.css'
import 'ew-solid-ui/components/statistic.css'
import 'ew-solid-ui/components/switch.css'
import 'ew-solid-ui/components/tag.css'
import 'ew-solid-ui/components/toast.css'
import 'ew-solid-ui/components/tooltip.css'
import 'ew-solid-ui/components/typography.css'

import './styles.css'
import { App } from './App'

render(() => <App />, document.getElementById('root')!)
