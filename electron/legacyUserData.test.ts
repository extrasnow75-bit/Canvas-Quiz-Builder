import { beforeEach, describe, expect, it, vi } from 'vitest'
import { join } from 'path'

const state = { packaged: true, isDir: true, symlink: false, newHasSettings: false }
const setPath = vi.fn()

vi.mock('electron', () => ({
  app: {
    get isPackaged() { return state.packaged },
    getPath: (name: string) => (name === 'appData' ? '/appdata' : join('/appdata', 'Canvas Quiz Builder')),
    setPath,
  },
}))
vi.mock('fs', () => ({
  lstatSync: () => {
    if (!state.isDir && !state.symlink) throw new Error('ENOENT')
    return { isDirectory: () => state.isDir, isSymbolicLink: () => state.symlink }
  },
  existsSync: () => state.newHasSettings,
}))

const OLD = join('/appdata', 'Canvas Quiz Creator')
const NEW = join('/appdata', 'Canvas Quiz Builder')

async function load() {
  vi.resetModules()
  return import('./legacyUserData')
}

beforeEach(() => {
  Object.assign(state, { packaged: true, isDir: true, symlink: false, newHasSettings: false })
  setPath.mockClear()
})

describe('legacy settings folder', () => {
  it('the installed app keeps using the Canvas Quiz Creator folder', async () => {
    await load()
    expect(setPath).toHaveBeenCalledWith('userData', OLD)
  })

  it('a dev run keeps its own folder', async () => {
    state.packaged = false
    await load()
    expect(setPath).not.toHaveBeenCalled()
  })

  it('a new install with no old folder uses the new one', async () => {
    state.isDir = false
    await load()
    expect(setPath).not.toHaveBeenCalled()
  })

  it('a symbolic link in place of the old folder is not followed', async () => {
    state.symlink = true
    await load()
    expect(setPath).not.toHaveBeenCalled()
  })

  it('someone who already has settings under the new name keeps them', async () => {
    state.newHasSettings = true
    await load()
    expect(setPath).not.toHaveBeenCalled()
  })

  it('the helper returns the old folder only when it applies', async () => {
    const { legacyUserDataDir } = await load()
    const yes = { isRealFolder: () => true, exists: () => false }
    expect(legacyUserDataDir('/appdata', NEW, yes)).toBe(OLD)
    expect(legacyUserDataDir('/appdata', OLD, yes)).toBeNull()
  })
})
