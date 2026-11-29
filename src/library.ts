import { validateLibrary } from './model';
import type { Library } from './model';

// The API returns computed prerequisite statuses; source validation accepts only authored statuses.
function sourceStatuses(data: unknown): unknown {
  if (typeof data !== 'object' || data === null || !('resources' in data) || !Array.isArray(data.resources)) return data;
  return {
    ...data,
    resources: data.resources.map(resource => {
      if (typeof resource === 'object' && resource !== null && 'status' in resource && resource.status === 'prerequisites') {
        return { ...resource, status: 'planned' };
      }
      return resource;
    }),
  };
}

export async function loadLibrary(): Promise<Library> {
  const response = await fetch('/api/library', {
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`The library request failed with status ${response.status}.`);
  return validateLibrary(sourceStatuses(await response.json()));
}
