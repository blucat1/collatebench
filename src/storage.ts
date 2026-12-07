import type { Campaign } from './types'

const KEY = 'active'
interface RecordValue {
  token: string
  campaign: Campaign
}
function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('collatebench-workspace', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('bench')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    request.onblocked = () =>
      reject(new Error('Close other Collatebench tabs and reload.'))
  })
}
export async function readWorkspace(): Promise<RecordValue | undefined> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const txn = db.transaction('bench')
    const request = txn.objectStore('bench').get(KEY)
    txn.oncomplete = () => {
      db.close()
      resolve(request.result)
    }
    txn.onerror = () => {
      db.close()
      reject(txn.error)
    }
  })
}
export async function saveWorkspace(
  campaign: Campaign,
  previousToken?: string,
): Promise<string> {
  const db = await openDb()
  const token = crypto.randomUUID()
  return new Promise((resolve, reject) => {
    const txn = db.transaction('bench', 'readwrite')
    const store = txn.objectStore('bench')
    const read = store.get(KEY)
    let stale = false
    read.onsuccess = () => {
      if ((read.result as RecordValue | undefined)?.token !== previousToken) {
        stale = true
        txn.abort()
        return
      }
      store.put({ token, campaign }, KEY)
    }
    txn.oncomplete = () => {
      db.close()
      resolve(token)
    }
    txn.onabort = () => {
      db.close()
      reject(
        new Error(
          stale
            ? 'Another tab saved a newer version. Download this tab’s backup if needed, then reload before editing.'
            : 'The browser could not save this change. Download a backup and check available storage.',
        ),
      )
    }
  })
}
