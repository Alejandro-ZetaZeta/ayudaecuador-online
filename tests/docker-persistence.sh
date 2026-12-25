#!/bin/sh
# Reutiliza la imagen construida por tests/docker-smoke.sh.
set -eu
export MSYS_NO_PATHCONV=1

image="${1:-ayudaecuador:prueba}"
run_id="${GITHUB_RUN_ID:-local}-$$-$(date +%s)"
volume="ayudaecuador-docker-persistence-${run_id}"
empty_volume="${volume}-empty"
container="ayudaecuador-docker-persistence-${run_id}"
empty_container="${container}-empty"
curator_token='docker-test-curator-token'
curator_hash=$(printf '%s' "$curator_token" | sha256sum | cut -d ' ' -f1)

cleanup() {
  set +e
  docker rm -f "$container" "$empty_container" >/dev/null 2>&1
  docker volume rm "$volume" "$empty_volume" >/dev/null 2>&1
}
trap cleanup EXIT HUP INT TERM

docker image inspect "$image" >/dev/null
docker volume create "$volume" >/dev/null
docker volume create "$empty_volume" >/dev/null

run_container() {
  docker run -d \
    --name "$1" \
    --network none \
    -e NODE_ENV=production \
    -e PORT=3000 \
    -e PERSISTENCE_DISABLED=0 \
    -e PERSISTENCE_DIR=/var/lib/ayudaecuador/data \
    -e UPLOADS_DIR=/app/data/uploads \
    -e SESSION_SECRET=docker-test-session-secret \
    -e LOPDP_HMAC_KEY=docker-test-lopdp-key-012345678901234567890123456789 \
    -e RECEIPT_SIGNING_KEY=docker-test-receipt-signing-key \
    -e PHASE2_CONTACT_KEY=docker-test-phase2-contact-key-012345678901234567 \
    -e CURATOR_TOKENS="coordinator:${curator_hash}" \
    -v "$2:/var/lib/ayudaecuador/data" \
    "$image" >/dev/null
}

wait_ready() {
  for _ in $(seq 1 60); do
    if docker exec "$1" node --input-type=module -e "const response = await fetch('http://127.0.0.1:3000/api/v1/health'); if (!response.ok) process.exit(1)" >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  echo "El contenedor $1 no estuvo listo en 60 segundos." >&2
  docker logs "$1" >&2 || true
  return 1
}

run_container "$container" "$volume"
wait_ready "$container"
first_container_id=$(docker inspect -f '{{.Id}}' "$container")

folio=$(docker exec -i "$container" node --input-type=module <<'JS'
import assert from 'node:assert/strict';

const base = 'http://127.0.0.1:3000';
const curator = 'docker-test-curator-token';
const sample = {
  actor_type: 'organizacion', donor_name: 'Donación sintética Docker', donor_contact: 'docker-test@example.invalid',
  intent: 'donar_bienes', category: 'agua', item_description: 'Agua sintética para prueba Docker', quantity: '3 cajas',
  origin_province: 'Pichincha', target_center_slug: 'mtdh-pichincha-quito-norte',
};
async function request(path, init, status) {
  const response = await fetch(base + path, init);
  const body = await response.json();
  assert.equal(response.status, status, JSON.stringify(body));
  return body;
}
const created = await request('/api/v1/donations', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sample),
}, 201);
const folio = created.donation?.folio;
assert.match(folio, /^DON-/);
const changed = await request(`/api/v1/donations/${encodeURIComponent(folio)}/status`, {
  method: 'PATCH', headers: { Authorization: `Bearer ${curator}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ status: 'almacenado', note: 'Cambio sintético Docker' }),
}, 200);
assert.equal(changed.donation.folio, folio);
assert.equal(changed.donation.status, 'almacenado');
assert.deepEqual(changed.donation.history.map(({ status }) => status), ['comprometido', 'almacenado']);
console.log(folio);
JS
)
echo "CREATED $folio almacenado [comprometido, almacenado]"

docker rm -f "$container" >/dev/null
container="${container}-recreated"
run_container "$container" "$volume"
wait_ready "$container"
second_container_id=$(docker inspect -f '{{.Id}}' "$container")
[ "$first_container_id" != "$second_container_id" ] || {
  echo 'El contenedor no fue recreado con un ID distinto.' >&2
  exit 1
}

docker exec -e "EXPECTED_FOLIO=$folio" -i "$container" node --input-type=module <<'JS'
import assert from 'node:assert/strict';
const response = await fetch(`http://127.0.0.1:3000/api/v1/donations/${encodeURIComponent(process.env.EXPECTED_FOLIO)}/qr`);
assert.equal(response.status, 200);
const body = await response.json();
const donation = body.donation;
assert.ok(donation);
assert.equal(donation.folio, process.env.EXPECTED_FOLIO);
assert.equal(donation.status, 'almacenado');
assert.deepEqual(donation.history.map(({ status }) => status), ['comprometido', 'almacenado']);
console.log(`PERSISTED ${donation.folio} almacenado [comprometido, almacenado]`);
JS

run_container "$empty_container" "$empty_volume"
wait_ready "$empty_container"
docker exec -e "EXPECTED_FOLIO=$folio" -i "$empty_container" node --input-type=module <<'JS'
import assert from 'node:assert/strict';
const response = await fetch(`http://127.0.0.1:3000/api/v1/donations/${encodeURIComponent(process.env.EXPECTED_FOLIO)}/qr`);
assert.equal(response.status, 404);
console.log('EMPTY VOLUME verified');
JS
