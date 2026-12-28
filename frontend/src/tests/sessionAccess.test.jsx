import React from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import axios from '../utils/axios'
import AuthWrapper from '../components/AuthWrapper'

const refuse = (message) => axios.get('/x', {
  adapter: (config) => Promise.reject(Object.assign(new Error('403'), {
    config,
    response: { status: 403, data: { message } },
  })),
}).catch(() => {})

const open = (path, user) => {
  localStorage.getItem.mockImplementation((key) => (key === 'user' && user ? JSON.stringify(user) : null))
  const page = (name) => <AuthWrapper>{name}</AuthWrapper>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element="login page" />
        <Route path="/" element={page('home page')} />
        <Route path="/admin/report" element={page('admin page')} />
      </Routes>
    </MemoryRouter>
  )
}

describe('session and access', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
    cleanup()
  })

  it('stays signed in when an action is not allowed', async () => {
    await refuse('Admin access required.')
    vi.advanceTimersByTime(3000)
    expect(localStorage.clear).not.toHaveBeenCalled()
  })

  it('signs out when the session has expired', async () => {
    await refuse('Invalid or expired token.')
    vi.advanceTimersByTime(3000)
    expect(localStorage.clear).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['nobody', null, 'login page'],
    ['a student', { role: 'user' }, 'home page'],
    ['an admin', { role: 'admin' }, 'admin page'],
  ])('sends %s to the right place from an admin link', (_who, user, expected) => {
    open('/admin/report', user)
    expect(screen.getByText(expected)).toBeInTheDocument()
  })
})
