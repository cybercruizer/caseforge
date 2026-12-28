import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import {
  deleteCustomComponent,
  deleteProject,
  getWorkspaceState,
  isBuiltinId,
  listComponents,
  listPresets,
  listProjects,
  resetBuiltinComponent,
  sanitizeComponentDef,
  saveProject,
  saveWorkspaceState,
  upsertComponent,
} from './server/db.ts';
import type { CaseProject } from './src/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Health/Bootstrap endpoint returning all persisted SQLite records
  app.get('/api/bootstrap', (_req, res) => {
    try {
      res.json({
        components: listComponents(),
        projects: listProjects(),
        presets: listPresets(),
        workspace: getWorkspaceState(),
      });
    } catch (err) {
      console.error('Bootstrap error:', err);
      res.status(500).json({ error: 'Failed to load database state' });
    }
  });

  // Components CRUD (supports editing both custom & built-in components)
  app.get('/api/components', (_req, res) => {
    try {
      res.json(listComponents());
    } catch (err) {
      console.error('List components error:', err);
      res.status(500).json({ error: 'Failed to read components' });
    }
  });

  app.post('/api/components', (req, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const fallbackId = `custom-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const sanitized = sanitizeComponentDef(
        body,
        typeof body?.id === 'string' && body.id.trim() ? body.id : fallbackId,
        true
      );
      if (!sanitized) {
        res.status(400).json({ error: 'Invalid component definition' });
        return;
      }
      const saved = upsertComponent(sanitized, false);
      res.status(201).json(saved);
    } catch (err) {
      console.error('Create component error:', err);
      res.status(500).json({ error: 'Failed to save component' });
    }
  });

  app.put('/api/components/:id', (req, res) => {
    try {
      const id = String(req.params.id ?? '').trim();
      const body = req.body as Record<string, unknown>;
      const sanitized = sanitizeComponentDef(
        body,
        id,
        isBuiltinId(id) ? false : Boolean(body?.isCustom)
      );
      if (!sanitized) {
        res.status(400).json({ error: 'Invalid component update' });
        return;
      }
      const saved = upsertComponent(sanitized, isBuiltinId(id));
      res.json(saved);
    } catch (err) {
      console.error('Update component error:', err);
      res.status(500).json({ error: 'Failed to update component' });
    }
  });

  app.post('/api/components/:id/reset', (req, res) => {
    try {
      const id = String(req.params.id ?? '').trim();
      const restored = resetBuiltinComponent(id);
      if (!restored) {
        res.status(404).json({ error: 'Built-in component not found' });
        return;
      }
      res.json(restored);
    } catch (err) {
      console.error('Reset component error:', err);
      res.status(500).json({ error: 'Failed to reset component' });
    }
  });

  app.delete('/api/components/:id', (req, res) => {
    try {
      const id = String(req.params.id ?? '').trim();
      const deleted = deleteCustomComponent(id);
      if (!deleted) {
        res.status(404).json({ error: 'Custom component not found' });
        return;
      }
      res.json({ deleted: true, id });
    } catch (err) {
      console.error('Delete component error:', err);
      res.status(500).json({ error: 'Failed to delete component' });
    }
  });

  // Projects CRUD
  app.get('/api/projects', (_req, res) => {
    try {
      res.json(listProjects());
    } catch (err) {
      console.error('List projects error:', err);
      res.status(500).json({ error: 'Failed to read projects' });
    }
  });

  app.post('/api/projects', (req, res) => {
    try {
      const proj = req.body as CaseProject;
      if (!proj || !Array.isArray(proj.placements) || !proj.enclosure || !proj.closure) {
        res.status(400).json({ error: 'Invalid project payload' });
        return;
      }
      const saved = saveProject(proj);
      res.status(201).json(saved);
    } catch (err) {
      console.error('Save project error:', err);
      res.status(500).json({ error: 'Failed to save project' });
    }
  });

  app.delete('/api/projects/:id', (req, res) => {
    try {
      const id = String(req.params.id ?? '').trim();
      const deleted = deleteProject(id);
      if (!deleted) {
        res.status(404).json({ error: 'Project not found' });
        return;
      }
      res.json({ deleted: true, id });
    } catch (err) {
      console.error('Delete project error:', err);
      res.status(500).json({ error: 'Failed to delete project' });
    }
  });

  // Active workspace autosave
  app.put('/api/workspace', (req, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      if (!body || !Array.isArray(body.placements) || !body.enclosure || !body.closure) {
        res.status(400).json({ error: 'Invalid workspace payload' });
        return;
      }
      saveWorkspaceState({
        name: typeof body.name === 'string' ? body.name.slice(0, 100) : 'Untitled Case',
        placements: body.placements,
        enclosure: body.enclosure,
        closure: body.closure,
        customCutouts: Array.isArray(body.customCutouts) ? body.customCutouts : [],
        disabledAutoCutoutIds: Array.isArray(body.disabledAutoCutoutIds)
          ? body.disabledAutoCutoutIds
          : [],
      });
      res.json({ ok: true });
    } catch (err) {
      console.error('Workspace save error:', err);
      res.status(500).json({ error: 'Failed to persist workspace' });
    }
  });

  // Frontend Vite middleware (dev) or static bundle (prod)
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.resolve(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CaseForge server listening on http://localhost:${PORT}`);
  });
}

startServer();
