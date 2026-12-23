import { useState } from 'react';
import { ButtonLink, Button, LoadError, Skeleton } from '../design/ui';
import { useWall, WallPosts } from '../WallPosts';

const PAGE = 12;

export default function Muro() {
  const { posts, failed, load } = useWall();
  const [limit, setLimit] = useState(PAGE);
  return (
    <div className="pub-stack pub-stack--loose">
      <div className="pub-stack">
        <h1 className="pub-h1" tabIndex={-1}>Así estamos ayudando</h1>
        <p className="pub-prose">Entregas y mensajes de la gente. El equipo revisa las fotos antes de publicarlas, pero no puede comprobar cada entrega.</p>
        <div><ButtonLink href="#ya-ayude">Contar que ayudé</ButtonLink></div>
      </div>
      {failed && <LoadError what="el muro" onRetry={load} />}
      {!posts && !failed && <Skeleton rows={3} />}
      {posts?.length === 0 && <p className="pub-prose">Todavía no hay nada publicado. Puedes ser la primera persona.</p>}
      {posts && posts.length > 0 && <WallPosts posts={posts.slice(0, limit)} />}
      {posts && posts.length > limit && <div><Button variant="quiet" onClick={() => setLimit(limit + PAGE)}>Ver más</Button></div>}
    </div>
  );
}
