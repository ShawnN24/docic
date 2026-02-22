'use client';

import { useState, useEffect } from 'react';

interface Repository {
  name: string;
  owner: string;
  full_name: string;
  description: string;
  private: boolean;
  updated_at: string;
  html_url: string;
  synced?: boolean;
  last_sync?: string;
  file_count?: number;
}

interface RepoSelectorProps {
  onRepoSynced?: () => void;
}

export default function RepoSelector({ onRepoSynced }: RepoSelectorProps) {
  const [repos, setRepos] = useState<Repository[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [githubToken, setGithubToken] = useState('');
  const [selectedRepo, setSelectedRepo] = useState<Repository | null>(null);
  const [error, setError] = useState('');

  const fetchRepos = async () => {
    if (!githubToken.trim()) {
      setError('Please enter a GitHub token');
      return;
    }

    setIsLoading(true);
    setError('');

    try {
      const apiUrl = process.env.NEXT_PUBLIC_LIST_REPOS_API_URL;
      if (!apiUrl) {
        throw new Error('List repos API URL not configured');
      }

      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: githubToken }),
      });

      if (!response.ok) {
        throw new Error('Failed to fetch repositories');
      }

      const data = await response.json();
      setRepos(data.repositories || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch repositories');
    } finally {
      setIsLoading(false);
    }
  };

  const syncRepo = async (repo: Repository) => {
    setIsSyncing(true);
    setError('');
    setSelectedRepo(repo);

    try {
      const apiUrl = process.env.NEXT_PUBLIC_GITHUB_SYNC_API_URL;
      if (!apiUrl) {
        throw new Error('GitHub sync API URL not configured');
      }

      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          owner: repo.owner,
          repo: repo.name,
          token: githubToken,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to sync repository');
      }

      const data = await response.json();
      
      // Update repo status
      setRepos(prev =>
        prev.map(r =>
          r.full_name === repo.full_name
            ? { ...r, synced: true, file_count: data.files_uploaded }
            : r
        )
      );

      if (onRepoSynced) {
        onRepoSynced();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to sync repository');
    } finally {
      setIsSyncing(false);
      setSelectedRepo(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <label htmlFor="github-token" className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">
          GitHub Personal Access Token
        </label>
        <div className="flex gap-2">
          <input
            id="github-token"
            type="password"
            value={githubToken}
            onChange={(e) => setGithubToken(e.target.value)}
            placeholder="ghp_xxxxxxxxxxxx"
            className="flex-1 rounded-lg border border-zinc-300 px-4 py-2 text-zinc-900 placeholder-zinc-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-50 dark:placeholder-zinc-400"
          />
          <button
            onClick={fetchRepos}
            disabled={isLoading || !githubToken.trim()}
            className="rounded-lg bg-blue-600 px-6 py-2 font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isLoading ? 'Loading...' : 'Load Repos'}
          </button>
        </div>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Need a token? Create one at{' '}
          <a
            href="https://github.com/settings/tokens/new?scopes=repo"
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-600 hover:underline dark:text-blue-400"
          >
            GitHub Settings
          </a>
          {' '}with <code className="rounded bg-zinc-100 px-1 dark:bg-zinc-800">repo</code> scope
        </p>
      </div>

      {error && (
        <div className="rounded-lg bg-red-50 p-4 text-sm text-red-800 dark:bg-red-900/20 dark:text-red-400">
          {error}
        </div>
      )}

      {repos.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
            Your Repositories ({repos.length})
          </h3>
          <div className="max-h-96 space-y-2 overflow-y-auto rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
            {repos.map((repo) => (
              <div
                key={repo.full_name}
                className="flex items-start justify-between rounded-lg border border-zinc-200 p-3 dark:border-zinc-700"
              >
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <h4 className="font-medium text-zinc-900 dark:text-zinc-50">
                      {repo.full_name}
                    </h4>
                    {repo.private && (
                      <span className="rounded bg-zinc-200 px-2 py-0.5 text-xs text-zinc-700 dark:bg-zinc-700 dark:text-zinc-300">
                        Private
                      </span>
                    )}
                    {repo.synced && (
                      <span className="rounded bg-green-100 px-2 py-0.5 text-xs text-green-800 dark:bg-green-900/20 dark:text-green-400">
                        ✓ Synced
                      </span>
                    )}
                  </div>
                  {repo.description && (
                    <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                      {repo.description}
                    </p>
                  )}
                  {repo.synced && repo.file_count !== undefined && (
                    <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-500">
                      {repo.file_count} files synced
                    </p>
                  )}
                </div>
                <button
                  onClick={() => syncRepo(repo)}
                  disabled={isSyncing && selectedRepo?.full_name === repo.full_name}
                  className="ml-4 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isSyncing && selectedRepo?.full_name === repo.full_name
                    ? 'Syncing...'
                    : repo.synced
                    ? 'Re-sync'
                    : 'Sync Docs'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
