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
 */
import { app } from 'electron'
import { existsSync } from 'fs'
import { join } from 'path'

export const LEGACY_FOLDER_NAME = 'Canvas Quiz Creator'

/** The old settings folder, if there is one. Kept pure so it can be tested without Electron. */
export function legacyUserDataDir(appData: string, exists: (path: string) => boolean): string | null {
  const dir = join(appData, LEGACY_FOLDER_NAME)
  return exists(dir) ? dir : null
}

const legacy = legacyUserDataDir(app.getPath('appData'), existsSync)
if (legacy) app.setPath('userData', legacy)
