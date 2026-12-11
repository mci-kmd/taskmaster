import { memo, useLayoutEffect, useRef, useState } from 'react'
import type { CopilotAsideContext } from '../../../../shared/app-types'
import { ChevronDownIcon, ForkIcon } from '../Icons'
import SessionMarkdown from './SessionMarkdown'

/** Maximum collapsed height (px) for the inherited reply preview; matches CSS `--aside-context-clamp`. */
const CLAMP_HEIGHT_PX = 210
const OVERFLOW_SLOP_PX = 16

/**
 * Anchors the top of an aside with the latest inherited message from its parent thread,
 * signalling that earlier thread history is carried in context above the branch point.
 */
const AsideContextAnchor = memo(function AsideContextAnchor({
  context
}: {
  context: CopilotAsideContext
}): React.JSX.Element {
  const { earlierMessageCount, lastMessage } = context
  const [expandedForId, setExpandedForId] = useState<string | null>(null)
  const [overflows, setOverflows] = useState(false)
  const bodyRef = useRef<HTMLDivElement>(null)
  const expanded = expandedForId === lastMessage.id

  useLayoutEffect(() => {
    const element = bodyRef.current
    if (!element) return
    const measure = (): void => {
      setOverflows(element.scrollHeight > CLAMP_HEIGHT_PX + OVERFLOW_SLOP_PX)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [lastMessage.id, lastMessage.content])

  const earlierLabel =
    earlierMessageCount > 0
      ? `${earlierMessageCount} earlier ${earlierMessageCount === 1 ? 'message' : 'messages'} in context`
      : 'From this thread'
  const roleLabel =
    lastMessage.role === 'assistant'
      ? lastMessage.model
        ? `Latest reply · ${lastMessage.model}`
        : 'Latest reply'
      : 'Latest message'
  const stackDepth = earlierMessageCount >= 2 ? 'many' : earlierMessageCount === 1 ? 'one' : null
  const clamped = overflows && !expanded

  return (
    <section className="tm-aside-context" aria-label="Inherited thread context">
      {stackDepth ? (
        <div className="tm-aside-context-stack" data-depth={stackDepth} aria-hidden="true" />
      ) : null}
      <div className="tm-aside-context-card">
        <header className="tm-aside-context-header">
          <span className="tm-aside-context-count">{earlierLabel}</span>
          <span className="tm-aside-context-role" title={roleLabel}>
            {roleLabel}
          </span>
        </header>
        <div
          ref={bodyRef}
          className="tm-aside-context-body"
          data-clamped={clamped || undefined}
          data-expanded={expanded || undefined}
        >
          {lastMessage.role === 'assistant' ? (
            <SessionMarkdown>{lastMessage.content}</SessionMarkdown>
          ) : (
            <p className="tm-aside-context-user">{lastMessage.content}</p>
          )}
        </div>
        {overflows ? (
          <div className="tm-aside-context-footer">
            <button
              type="button"
              className="tm-aside-context-toggle"
              aria-expanded={expanded}
              onClick={() => setExpandedForId(expanded ? null : lastMessage.id)}
            >
              <ChevronDownIcon className="tm-aside-context-toggle-icon" aria-hidden="true" />
              <span>{expanded ? 'Show less' : 'Show full reply'}</span>
            </button>
          </div>
        ) : null}
      </div>
      <div className="tm-aside-context-seam" role="separator" aria-label="Aside starts here">
        <span className="tm-aside-context-seam-label">
          <ForkIcon aria-hidden="true" />
          <span>Aside starts here</span>
        </span>
      </div>
    </section>
  )
})

export default AsideContextAnchor
