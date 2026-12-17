import { For, Show } from 'solid-js'
import { Button, Card, Flex, Kbd, Link, List, ListItem, LoadingOverlay, Paragraph, Text, Title } from 'ew-solid-ui'

interface TitleScreenProps {
  best: number
  version: string
  ready: boolean
  loading: boolean
  progress: number
  decoding: boolean
  error: boolean
  errorLabel: string
  retryLabel: string
  onDeploy: () => void
  onRetry: () => void
}

const FRIEND_LINKS = [
  { label: '源码仓库', href: 'https://github.com/ew-solid-ui/black-rain-requiem' },
  { label: 'Solid.js', href: 'https://www.solidjs.com/' },
  { label: 'ew-solid-ui', href: 'https://ew-solid-ui.eveningwater.com/' },
  { label: 'Three.js', href: 'https://threejs.org/' },
]

const BRIEFS: Array<{ index: string; title: string; desc: string }> = [
  { index: '01', title: '波次生存', desc: '每波感染者数量递增，清空后会有短暂喘息并空投补给箱。' },
  { index: '02', title: '补给物资', desc: '走过发光的补给箱即可拾取医疗包与弹药，不要错过。' },
  {
    index: '03',
    title: '爆头压制',
    desc: '瞄准头部射击可造成致命伤害，VXR-30 全自动步枪是唯一的依靠。',
  },
  { index: '04', title: '推搡解围', desc: '被包围时按 V 将面前的感染者推开，争取换弹与治疗的时间。' },
]

export function TitleScreen(props: TitleScreenProps) {
  return (
    <Flex vertical justify="between" class="title-screen">
      <Flex class="title-shade" aria-hidden="true" />
      <Flex align="center" justify="between" class="title-frame">
        <Flex vertical class="title-main-block">
          <Flex align="center" gap={14} class="title-kicker">
            <Flex class="kicker-line" />
            <Text class="ui-inherit">BLACK RAIN · REQUIEM</Text>
          </Flex>
          <Title level={1} class="title-main">
            黑雨
            <Text class="ui-inherit title-colon">：</Text>
            <Text class="ui-inherit title-sub-main">安魂曲</Text>
          </Title>
          <Flex align="center" wrap gap={12} class="title-location">
            <Text class="ui-inherit">老城区 · 旧邮局街</Text>
            <Text class="ui-inherit title-sep">//</Text>
            <Text class="ui-inherit">第 7 号隔离区</Text>
          </Flex>
          <Flex vertical class="title-desc-group">
            <Paragraph class="title-desc">雨已经下了十七天，感染潮吞没了整座旧城。</Paragraph>
            <Paragraph class="title-desc">
              你是最后一名留守者——守住这条街，撑过每一波感染者，直到黎明。
            </Paragraph>
          </Flex>
          <Flex align="center" wrap gap={22} class="title-actions">
            <Button
              variant="primary"
              size="lg"
              class="deploy-btn"
              disabled={!props.ready}
              onClick={() => props.onDeploy()}
            >
              {props.ready ? '部署开始' : '正在准备街区'}
            </Button>
            <Show
              when={props.loading || props.error}
              fallback={
                <Flex align="center" gap={8} class="title-start-hint">
                  <Flex class="hint-pulse" />
                  <Text class="ui-inherit">点击部署后锁定鼠标</Text>
                  <Kbd size="sm" keys={['Esc']} />
                  <Text class="ui-inherit">暂停行动</Text>
                </Flex>
              }
            >
              <LoadingOverlay
                variant="inline"
                backdrop={false}
                visible
                error={props.error}
                errorLabel={props.errorLabel}
                retryLabel={props.retryLabel}
                onRetry={props.onRetry}
                indeterminate={!props.error && (props.decoding || props.progress === 0)}
                progress={props.progress}
                label={props.decoding ? '正在解压与解码模型' : '正在加载街区模型'}
                class="title-loading"
              />
            </Show>
          </Flex>
          <Show when={props.best > 0}>
            <Flex align="center" gap={5} class="title-best">
              <Text class="ui-inherit">最佳战绩</Text>
              <Text strong class="ui-inherit title-best-num">
                {props.best}
              </Text>
              <Text class="ui-inherit">分</Text>
            </Flex>
          </Show>
        </Flex>

        <Card bare class="title-brief">
          <Text class="ui-inherit brief-title">行动简报</Text>
          <List class="brief-list" split={false}>
            <For each={BRIEFS}>
              {(item) => (
                <ListItem>
                  <Text class="ui-inherit brief-index">{item.index}</Text>
                  <Flex vertical class="brief-body">
                    <Text strong class="ui-inherit brief-item-title">
                      {item.title}
                    </Text>
                    <Paragraph class="brief-desc">{item.desc}</Paragraph>
                  </Flex>
                </ListItem>
              )}
            </For>
          </List>
        </Card>
      </Flex>
      <Flex align="center" justify="between" wrap gap={12} class="title-footer">
        <Text class="ui-inherit title-footer-version">{props.version}</Text>
        <Text class="ui-inherit title-footer-scene">雨夜 · 老城区 · 程序化 3D 场景</Text>
        <Flex
          align="center"
          justify="center"
          wrap
          gap={14}
          class="friend-links"
          role="navigation"
          aria-label="友情链接"
        >
          <Text class="ui-inherit friend-links-label">友情链接</Text>
          <For each={FRIEND_LINKS}>
            {(item) => (
              <Link
                bare
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                class="friend-link"
                underline={false}
              >
                {item.label}
              </Link>
            )}
          </For>
        </Flex>
        <Text class="ui-inherit title-footer-tip">建议佩戴耳机游玩</Text>
      </Flex>
    </Flex>
  )
}
