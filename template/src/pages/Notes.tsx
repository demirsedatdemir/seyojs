import { useData } from 'seyojs'
import type { Note } from '../api'

/** Verisi sunucuda yüklenen sayfa: `useData()` yükleyicinin döndürdüğü değeri verir */
export default function Notes() {
  const notes = useData<Note[]>()
  return (
    <>
      <h1>Notlar</h1>
      <ul>
        {notes.map((note) => (
          <li key={note.id}>{note.title}</li>
        ))}
      </ul>
    </>
  )
}
