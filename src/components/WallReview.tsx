import { useCallback, useEffect, useState } from 'react';
import { curatorAuthHeaders } from '../lib/curatorSession';
import { WALL_KINDS, type TeamWallPost } from '../types/wall';
import { Actions, Button, Choices, Empty, List, LoadError, Row, Section, Skeleton, Status } from './ui/admin';

const API = '/api/v1/muro';
const PAGE = 20;
const when = new Intl.DateTimeFormat('es-EC', {
  timeZone: 'America/Guayaquil', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

/** Se ve borrosa hasta tocarla: quien revisa decide cuándo mirarla. */
function ReviewPhoto({ id, index }: { id: string; index: number }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [clear, setClear] = useState(false);
  useEffect(() => {
    let made: string | null = null;
    let alive = true;
    fetch(`${API}/${id}/fotos/${index}`, { headers: curatorAuthHeaders() })
      .then((res) => (res.ok ? res.blob() : Promise.reject(new Error())))
      .then((blob) => {
        if (!alive) return;
        made = URL.createObjectURL(blob);
        setUrl(made);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [id, index]);
  if (failed) return <p className="pub-error">No se pudo cargar la foto {index + 1}.</p>;
  return (
    <button type="button" className="adm-review-photo" aria-pressed={clear} aria-label={clear ? `Ocultar la foto ${index + 1}` : `Mostrar la foto ${index + 1}`} onClick={() => setClear(!clear)}>
      {url && <img src={url} alt="" style={clear ? undefined : { filter: 'blur(22px)' }} />}
      {!clear && <span>Tocar para ver</span>}
    </button>
  );
}

function Item({ post: p, open, onChange, onDeleted }: { post: TeamWallPost; open: boolean; onChange: (p: TeamWallPost) => void; onDeleted: () => void }) {
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async (method: 'PATCH' | 'DELETE', status?: TeamWallPost['status']) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${API}/${p.id}`, {
        method,
        headers: curatorAuthHeaders(status && { 'Content-Type': 'application/json' }),
        body: status && JSON.stringify({ status }),
      });
      const body = res.status === 204 ? {} : await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'No se pudo completar la acción.');
      if (method === 'DELETE') onDeleted();
      else onChange(body.post);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const live = p.status === 'publicada';
  const where = [p.place, p.province].filter(Boolean).join(', ');
  return (
    <Row
      title={p.text}
      meta={[WALL_KINDS.find((k) => k.id === p.kind)?.label, p.name || 'Anónimo', where, when.format(new Date(p.created_at))].filter(Boolean).join(' · ')}
      aside={live ? <Status tone="success">En el muro</Status> : p.may_publish ? <Status tone="warn">Por revisar</Status> : <Status>Solo equipo</Status>}
      defaultOpen={open}
    >
      {p.same_photo_as && <p><Status tone="danger">Foto repetida</Status> Es igual a una de {p.same_photo_as}.</p>}
      {p.photos > 0 && <div className="flex flex-wrap gap-3">{Array.from({ length: p.photos }, (_, i) => <ReviewPhoto key={i} id={p.id} index={i} />)}</div>}
      {!p.may_publish && <p>La persona pidió no publicarlo.</p>}
      {confirming ? (
        <div className="pub-field">
          <p>¿Borrar el envío y sus fotos? No se puede deshacer.</p>
          <Actions>
            <Button variant="danger" autoFocus busy={busy} onClick={() => void send('DELETE')}>Sí, borrar</Button>
            <Button variant="quiet" onClick={() => setConfirming(false)}>Cancelar</Button>
          </Actions>
        </div>
      ) : (
        <Actions>
          {live && <Button variant="quiet" busy={busy} onClick={() => void send('PATCH', 'pendiente')}>Quitar del muro</Button>}
          {!live && p.may_publish && <Button busy={busy} onClick={() => void send('PATCH', 'publicada')}>Publicar en el muro</Button>}
          <Button variant="quiet" onClick={() => setConfirming(true)}>Borrar</Button>
        </Actions>
      )}
      {error && <p role="alert" className="pub-error">{error}</p>}
    </Row>
  );
}

export default function WallReview({ role }: { role: string }) {
  if (['super_admin', 'coordinator', 'official_media'].includes(role)) return <Inbox />;
  return <Empty title="Entra para revisar el muro">Las fotos sin revisar solo las ve el equipo.</Empty>;
}

function Inbox() {
  const [posts, setPosts] = useState<TeamWallPost[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<'revisar' | 'muro' | 'equipo'>('revisar');
  const [limit, setLimit] = useState(PAGE);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${API}/equipo`, { headers: curatorAuthHeaders() });
      if (!res.ok) throw new Error();
      setPosts((await res.json()).posts);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const inFilter = (f: typeof filter) => (posts ?? []).filter((p) => (p.status === 'publicada' ? 'muro' : p.may_publish ? 'revisar' : 'equipo') === f);
  const visible = inFilter(filter);
  const option = (id: typeof filter, label: string) => ({ id, label: posts ? `${label} (${inFilter(id).length})` : label });

  return (
    <Section hint="Nada sale en público hasta que lo apruebes. Fíjate en caras de niños, direcciones y fotos fuera de lugar." actions={<Button variant="quiet" compact onClick={() => void load()}>Actualizar</Button>}>
      <Choices
        label="Filtrar el muro"
        options={[option('revisar', 'Por revisar'), option('muro', 'En el muro'), option('equipo', 'Solo equipo')]}
        value={filter}
        onChange={(f) => { setFilter(f); setLimit(PAGE); }}
      />
      {failed && <LoadError what="el muro" onRetry={() => void load()} />}
      {!posts && !failed && <Skeleton />}
      {posts && !visible.length && <Empty title={filter === 'revisar' ? 'No hay nada por revisar' : 'Todavía no hay nada aquí'} />}
      {visible.length > 0 && (
        <List label="Envíos">
          {visible.slice(0, limit).map((p, i) => (
            <Item
              key={p.id}
              post={p}
              open={i === 0 && filter === 'revisar'}
              onChange={(next) => setPosts((old) => old?.map((x) => (x.id === next.id ? next : x)) ?? null)}
              onDeleted={() => setPosts((old) => old?.filter((x) => x.id !== p.id) ?? null)}
            />
          ))}
        </List>
      )}
      {visible.length > limit && <div><Button variant="quiet" onClick={() => setLimit(limit + PAGE)}>Ver más ({visible.length - limit})</Button></div>}
    </Section>
  );
}
