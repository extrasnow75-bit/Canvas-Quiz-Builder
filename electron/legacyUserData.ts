/**
 * Keeps an update from the old app name from losing people's saved settings.
 *
 * Until v0.4.1 the app was called Canvas Quiz Creator. Electron keeps each app's settings,
 * saved sign-ins and keys in a folder named after the app, so renaming it to Canvas Quiz Builder
 * would point the app at a new, empty folder. When the old folder exists, the app keeps using it.
 *
 * This must run before any module reads app.getPath('userData'), which is why main.ts imports
 * this file first.
 *
 * On Windows the saved sign-ins and keys carry over. On a Mac they are encrypted with a key that
 * macOS files under the app's name, so after the rename they cannot be read: the app treats them
 * as not set and asks for them again, once. Other settings carry over on both.
 *
 * The old folder is used only by the installed app (a dev run keeps its own folder, so it never
 * rewrites the installed app's saved keys), only when it is a real folder rather than a link to
 * somewhere else, and only while the new folder has no settings of its own.
 */
import { app } from 'electron'
import { lstatSync, existsSync } from 'fs'
import { join } from 'path'

export const LEGACY_FOLDER_NAME = 'Canvas Quiz Creator'

export interface FolderCheck {
  /** True for a real directory; false for a file, a symbolic link or nothing there. */
  isRealFolder: (path: string) => boolean
  exists: (path: string) => boolean
}

/** The old settings folder to use, if any. Kept pure so it can be tested without Electron. */
export function legacyUserDataDir(appData: string, currentUserData: string, fs: FolderCheck): string | null {
  const dir = join(appData, LEGACY_FOLDER_NAME)
  if (dir === currentUserData) return null
  if (!fs.isRealFolder(dir)) return null
  // Someone who has already used the new name keeps the new folder.
  if (fs.exists(join(currentUserData, 'settings.json'))) return null
  return dir
}

const realFolder = (path: string): boolean => {
  try {
    const s = lstatSync(path)
    return s.isDirectory() && !s.isSymbolicLink()
  } catch {
    return false
  }
}

/** True when this run uses the old Canvas Quiz Creator folder, i.e. the person updated from it. */
export let usingLegacyFolder = false

if (app.isPackaged) {
  const legacy = legacyUserDataDir(app.getPath('appData'), app.getPath('userData'), { isRealFolder: realFolder, exists: existsSync })
  if (legacy) {
    app.setPath('userData', legacy)
    usingLegacyFolder = true
  }
}
