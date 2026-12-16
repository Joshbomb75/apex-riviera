// Limits are UTF-16 code units, checked before JSON.parse allocates a graph.
// Missing slots are normal on first play. A damaged slot follows the same
// in-memory fallback as blocked storage and is left intact for recovery.
export const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)

export function readSlot(storage, key, limit) {
  const raw = storage.getItem(key)
  if (raw == null) return null
  if (typeof raw !== 'string' || raw.length > limit) throw Error('Invalid save size')
  const data = JSON.parse(raw)
  if (!object(data)) throw Error('Invalid save format')
  return data
}

// Recheck the destination before replacing progress. An older game or another
// window may have written it since launch. Callers handle failures like quota.
export function writeProgress(storage, key, value, limit, valid) {
  const previous = readSlot(storage, key, limit)
  if (previous && valid && !valid(previous)) throw Error('Unrecognized save format')
  const text = JSON.stringify(value)
  if (text.length > limit) throw Error('Save exceeds limit')
  storage.setItem(key, text)
}
