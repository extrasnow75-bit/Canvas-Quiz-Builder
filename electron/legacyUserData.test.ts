import { describe, expect, it, vi } from 'vitest'
import { join } from 'path'

const setPath = vi.fn()
vi.mock('electron', () => ({ app: { getPath: () => '/appdata', setPath } }))
vi.mock('fs', () => ({ existsSync: () => false }))

const { legacyUserDataDir, LEGACY_FOLDER_NAME } = await import('./legacyUserData')

describe('legacyUserDataDir', () => {
  it('uses the Canvas Quiz Creator folder when it exists', () => {
    expect(legacyUserDataDir('/appdata', () => true)).toBe(join('/appdata', 'Canvas Quiz Creator'))
    expect(LEGACY_FOLDER_NAME).toBe('Canvas Quiz Creator')
  })

  it('leaves the default folder alone for a new install', () => {
    expect(legacyUserDataDir('/appdata', () => false)).toBeNull()
    expect(setPath).not.toHaveBeenCalled()
  })
})
