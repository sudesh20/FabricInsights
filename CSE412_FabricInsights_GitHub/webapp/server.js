import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { routeQuestion } from './src/data/route-server.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const port = Number(process.env.PORT || 5173);
app.use(express.json({ limit: '8kb' }));
app.get('/data/pglite.data', (_req, res) => {
  res.type('application/octet-stream').sendFile(path.join(__dirname, 'public', 'data', 'pglite.data'));
});
app.get('/data/pglite.wasm', (_req, res) => {
  res.type('application/wasm').sendFile(path.join(__dirname, 'public', 'data', 'pglite.wasm'));
});

app.get('/api/status', (_req, res) => res.json({ llmEnabled: Boolean(process.env.GEMINI_API_KEY) }));
app.post('/api/route', async (req, res) => {
  const question = typeof req.body?.question === 'string' ? req.body.question.trim().slice(0, 500) : '';
  if (!question) return res.status(400).json({ error: 'Enter a manufacturing question.' });
  if (!process.env.GEMINI_API_KEY) {
    const analysis = routeQuestion(question);
    if (!analysis) return res.status(422).json({ error: 'Question is outside the supported analyses.' });
    return res.json({ analysis, mode: 'keyword' });
  }
  try {
    const { GoogleGenAI } = await import('@google/genai');
    const client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const interaction = await client.interactions.create({
      model: process.env.GEMINI_MODEL || 'gemini-3.8-flash',
      input: `Choose the single best supported database analysis for this question. Do not answer from memory or invent data. Supported IDs: idle, utilization, downtime, bottlenecks, lines, jobs, machine12. Question: ${question}`,
      tools: [{
        type: 'function', name: 'select_manufacturing_analysis',
        description: 'Select a supported read-only manufacturing database analysis.',
        parameters: {
          type: 'object', properties: { analysis: { type: 'string', enum: ['idle','utilization','downtime','bottlenecks','lines','jobs','machine12'] } },
          required: ['analysis']
        }
      }]
    });
    const step = interaction.steps?.find((item) => item.type === 'function_call' && item.name === 'select_manufacturing_analysis');
    let args = step?.arguments || {};
    if (typeof args === 'string') args = JSON.parse(args);
    const allowed = new Set(['idle','utilization','downtime','bottlenecks','lines','jobs','machine12']);
    if (!allowed.has(args.analysis)) throw new Error('No supported analysis selected.');
    res.json({ analysis: args.analysis, mode: 'gemini' });
  } catch (error) {
    console.error('Question routing failed:', error?.message || error);
    const fallback = routeQuestion(question);
    if (fallback) return res.json({ analysis: fallback, mode: 'keyword-fallback' });
    res.status(502).json({ error: 'AI routing failed. Select an analysis from the library or rephrase the question.' });
  }
});

if (process.env.NODE_ENV === 'production') {
  const dist = path.join(__dirname, 'dist');
  app.use(express.static(dist));
  app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
} else {
  const vite = await createViteServer({ server: { middlewareMode: true, hmr: { server: undefined } }, appType: 'spa' });
  app.use(vite.middlewares);
}

app.listen(port, '127.0.0.1', () => {
  console.log(`Manufacturing Insights is running at http://127.0.0.1:${port}`);
});
