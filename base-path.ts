/** Vite `base`: `/<repo-name>/` when GITHUB_REPOSITORY is set (CI), `/` locally. */
export function basePath(): string {
  const repo = process.env.GITHUB_REPOSITORY;
  if (!repo) return '/';
  const name = repo.split('/')[1];
  return name ? `/${name}/` : '/';
}
