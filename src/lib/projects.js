/** Project load/save helpers (Base44 entities). */
import { base44 } from '@/api/base44Client';
import * as T from '@/editor/timeline';
import { canvasSize } from '@/editor/presets';

const Project = base44.entities.Project;
const ProjectVersion = base44.entities.ProjectVersion;

/** Very large timelines are stored as a file instead of a text field. */
const INLINE_LIMIT = 900_000; // characters

export async function createProject({ name, aspect_ratio = '16:9', short = 1080, fps = 30, timeline = null, template_id = null }) {
  const size = canvasSize(aspect_ratio, short);
  const tl = timeline ? { ...timeline, canvas: { ...timeline.canvas, ...size, fps } } : T.createTimeline({ ...size, fps });
  return Project.create({
    name: name || 'Untitled video',
    aspect_ratio,
    width: size.width,
    height: size.height,
    fps,
    duration_ms: T.getDuration(tl),
    timeline_json: T.serialize(tl),
    template_id,
    status: 'active',
    last_opened_at: new Date().toISOString(),
  });
}

export async function loadProject(id) {
  const project = await Project.get(id);
  let json = project.timeline_json;
  if (!json && project.timeline_file_url) json = await (await fetch(project.timeline_file_url)).text();
  const timeline = json ? T.deserialize(json) : T.createTimeline({ width: project.width, height: project.height, fps: project.fps });
  Project.update(id, { last_opened_at: new Date().toISOString() }).catch(() => {});
  return { project, timeline };
}

async function storeTimeline(timeline) {
  const json = T.serialize(timeline);
  if (json.length <= INLINE_LIMIT) return { timeline_json: json, timeline_file_url: null };
  const file = new File([json], 'timeline.json', { type: 'application/json' });
  const { file_url } = await base44.integrations.Core.UploadFile({ file });
  return { timeline_json: null, timeline_file_url: file_url };
}

export async function saveProject(id, timeline, extra = {}) {
  const stored = await storeTimeline(timeline);
  return Project.update(id, { ...stored, duration_ms: T.getDuration(timeline), ...extra });
}

export async function snapshotVersion(projectId, timeline, reason = 'autosave', label = '') {
  const prev = await ProjectVersion.filter({ project_id: projectId }, '-version_no', 1);
  const version_no = (prev[0]?.version_no || 0) + 1;
  const stored = await storeTimeline(timeline);
  const v = await ProjectVersion.create({ project_id: projectId, version_no, reason, label, ...stored });
  // Keep the newest 30 versions.
  const all = await ProjectVersion.filter({ project_id: projectId }, '-version_no', 60);
  for (const old of all.slice(30)) ProjectVersion.delete(old.id).catch(() => {});
  return v;
}

export async function listVersions(projectId) {
  return ProjectVersion.filter({ project_id: projectId }, '-version_no', 30);
}

export async function versionTimeline(v) {
  const json = v.timeline_json || (v.timeline_file_url ? await (await fetch(v.timeline_file_url)).text() : null);
  return json ? T.deserialize(json) : null;
}

/** Download a project as a .advarix.json file (backup / move). */
export function exportProjectFile(project, timeline) {
  const data = { app: 'advarix-studio', format: 1, exported_at: new Date().toISOString(), project: { name: project.name, aspect_ratio: project.aspect_ratio, fps: project.fps }, timeline };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${(project.name || 'project').replace(/[^\w-]+/g, '_')}.advarix.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** Import a .advarix.json file as a new project. */
export async function importProjectFile(file) {
  const data = JSON.parse(await file.text());
  if (data.app !== 'advarix-studio' || !data.timeline) throw new Error('This is not an Advarix Studio project file.');
  const tl = T.deserialize(data.timeline);
  return Project.create({
    name: `${data.project?.name || 'Imported project'} (imported)`,
    aspect_ratio: data.project?.aspect_ratio || '16:9',
    width: tl.canvas.width,
    height: tl.canvas.height,
    fps: tl.canvas.fps,
    duration_ms: T.getDuration(tl),
    timeline_json: T.serialize(tl),
    status: 'active',
  });
}
