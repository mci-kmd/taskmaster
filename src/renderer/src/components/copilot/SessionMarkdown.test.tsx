// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setCodeWrap } from './code-wrap'
import SessionMarkdown from './SessionMarkdown'

const STORAGE_KEY = 'taskmaster:code-wrap'

afterEach(() => {
  cleanup()
  setCodeWrap(false)
  window.localStorage.removeItem(STORAGE_KEY)
})

describe('SessionMarkdown code block line wrapping', () => {
  it('toggles line wrap across code blocks and remembers the preference', () => {
    const { container } = render(
      <SessionMarkdown>{'```ts\nconst a = 1\n```\n\n```txt\nsecond block\n```'}</SessionMarkdown>
    )

    const blocks = [...container.querySelectorAll('.tm-session-code')]
    expect(blocks).toHaveLength(2)
    expect(blocks.every((block) => !block.hasAttribute('data-wrap'))).toBe(true)

    const [firstWrap, secondWrap] = screen.getAllByRole('button', { name: 'Wrap lines' })
    const [firstCopy] = screen.getAllByRole('button', { name: 'Copy code' })
    expect(firstWrap.parentElement).toBe(firstCopy.parentElement)
    expect(firstWrap.getAttribute('aria-pressed')).toBe('false')
    expect(secondWrap.getAttribute('aria-pressed')).toBe('false')

    fireEvent.click(firstWrap)
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe('true')
    expect(blocks.every((block) => block.hasAttribute('data-wrap'))).toBe(true)
    const activeButtons = screen.getAllByRole('button', { name: 'Disable line wrap' })
    expect(activeButtons).toHaveLength(2)
    expect(activeButtons.every((btn) => btn.getAttribute('aria-pressed') === 'true')).toBe(true)

    fireEvent.click(activeButtons[1])
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe('false')
    expect(blocks.every((block) => !block.hasAttribute('data-wrap'))).toBe(true)
  })

  it('restores remembered line wrap state on load', async () => {
    window.localStorage.setItem(STORAGE_KEY, 'true')
    vi.resetModules()
    const { default: ReloadedSessionMarkdown } = await import('./SessionMarkdown')
    const { setCodeWrap: resetReloaded } = await import('./code-wrap')

    try {
      const { container } = render(
        <ReloadedSessionMarkdown>{'```md\nlong line\n```'}</ReloadedSessionMarkdown>
      )
      const block = container.querySelector('.tm-session-code')
      expect(block?.hasAttribute('data-wrap')).toBe(true)
      expect(
        screen.getByRole('button', { name: 'Disable line wrap' }).getAttribute('aria-pressed')
      ).toBe('true')
    } finally {
      resetReloaded(false)
    }
  })
})
