import { Show } from 'solid-js'
import { Button, Flex, Paragraph, Statistic, Tag, Text, Title } from 'ew-solid-ui'
import type { GameOverStats } from '../game/types'

interface GameOverScreenProps {
  stats: GameOverStats
  onRetry: () => void
  onMenu: () => void
}

function formatTime(seconds: number) {
  const s = Math.floor(seconds)
  if (s < 60) return `${s} 秒`
  return `${Math.floor(s / 60)} 分 ${s % 60} 秒`
}

function pad2(n: number) {
  return String(n).padStart(2, '0')
}

export function GameOverScreen(props: GameOverScreenProps) {
  return (
    <Flex align="center" justify="center" class="gameover-screen">
      <Flex class="gameover-vignette" />
      <Flex vertical align="center" class="gameover-inner">
        <Text class="ui-inherit go-kicker">BLACK RAIN · REQUIEM</Text>
        <Title level={1} class="go-title">
          被淹没
        </Title>
        <Paragraph class="go-sub">感染潮吞没了旧城区 · 你倒在了第 {pad2(props.stats.wave)} 波</Paragraph>

        <Flex class="go-stats">
          <Statistic class="go-stat" title="抵达波次" value={pad2(props.stats.wave)} />
          <Statistic class="go-stat" title="消灭感染者" value={props.stats.kills} />
          <Statistic class="go-stat go-stat--sm" title="存活时间" value={formatTime(props.stats.time)} />
          <Statistic class="go-stat" title="得分" value={props.stats.score} />
        </Flex>

        <Flex align="center" justify="center" gap={6} class="go-best">
          <Text class="ui-inherit">最佳战绩</Text>
          <Text strong class="ui-inherit go-best-num">
            {props.stats.best}
          </Text>
          <Text class="ui-inherit">分</Text>
          <Show when={props.stats.newBest}>
            <Tag tone="danger" variant="solid" size="sm" class="go-newbest">
              新纪录！
            </Tag>
          </Show>
        </Flex>

        <Flex align="center" justify="center" wrap gap={14} class="go-actions">
          <Button variant="primary" size="lg" onClick={() => props.onRetry()}>
            再试一次
          </Button>
          <Button size="lg" onClick={() => props.onMenu()}>
            返回标题
          </Button>
        </Flex>
      </Flex>
    </Flex>
  )
}
