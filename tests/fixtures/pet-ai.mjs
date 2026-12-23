// Se carga solo en el proceso de pruebas, sin llamadas al servicio real.
import { GoogleGenAI } from '@google/genai';
import { appendFileSync } from 'node:fs';
const client = new GoogleGenAI({ apiKey: 'prueba-local' });
Object.getPrototypeOf(client.interactions).create = async function (request) {
  appendFileSync(process.env.PET_AI_LOG, JSON.stringify(request) + '\n');
  if (request.response_format.schema.properties.suggested_profile) {
    return { output_text: JSON.stringify({ suggested_profile: 'Perro de prueba', physical_description: 'Pelaje claro y corto.' }) };
  }
  const text = typeof request.input === 'string' ? request.input : request.input.find(item => item.type === 'text').text;
  const ref = JSON.parse(text).candidatos_activos_opuestos[0].case_id;
  const row = {
    case_id: ref, affinity_band: 'media', matching_signals: ['Pelaje claro'],
    divergences: [], verification_checklist: ['Revisar con el refugio'], rationale: 'Contrastar con un revisor.',
  };
  const candidates = [{ ...row, case_id: 'sin-referencia' }, { ...row, affinity_band: 'automática' }, row, row];
  return { output_text: JSON.stringify({ analysis_summary: 'Requiere revisión humana.', candidates }) };
};
