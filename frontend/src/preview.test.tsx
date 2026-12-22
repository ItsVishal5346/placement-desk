// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { RolePreview } from './public-pages'

afterEach(cleanup)

it('switches perspectives by keyboard and keeps a single tab stop', () => {
  render(<RolePreview />)
  const tabs = screen.getAllByRole('tab')
  for (const [key, index] of [['ArrowRight', 1], ['End', 2], ['ArrowRight', 0], ['ArrowLeft', 2], ['Home', 0]] as const) {
    fireEvent.keyDown(screen.getByRole('tab', { selected: true }), { key })
    expect(document.activeElement).toBe(tabs[index])
    expect(tabs.filter(t => t.tabIndex === 0)).toEqual([tabs[index]])
    expect(screen.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe(tabs[index].id)
  }
  fireEvent.click(tabs[1])
  expect(screen.getByText('24 candidates')).toBeDefined()
  expect(screen.getByText('Graduate Data Analyst')).toBeDefined()
  expect(screen.queryByRole('button')).toBeNull()
})
