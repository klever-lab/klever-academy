import { useCallback, useEffect, useState } from 'react';
import { ArrowUpRight, CircleHelp, RefreshCw } from 'lucide-react';
import { loadArenaProfile, loadArenaStats } from '../arena';
import type { ArenaProfile, ArenaStanding, ArenaStats } from '../arena';
import { Dialog } from './ui';

type ArenaTab = 'standings' | 'matches';

function formatDate(epochSeconds: number): string {
  return new Date(epochSeconds * 1000).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function ArenaView({ onHelp }: { onHelp: () => void }) {
  const [stats, setStats] = useState<ArenaStats | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<ArenaTab>('standings');
  const [selected, setSelected] = useState<ArenaStanding | null>(null);
  const [profile, setProfile] = useState<ArenaProfile | null>(null);
  const [profileError, setProfileError] = useState('');

  const refresh = useCallback(() => {
    setLoading(true);
    setError('');
    loadArenaStats()
      .then(data => setStats(data))
      .catch(reason => setError(reason instanceof Error ? reason.message : String(reason)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (!selected) {
      setProfile(null);
      setProfileError('');
      return;
    }
    let active = true;
    setProfile(null);
    setProfileError('');
    loadArenaProfile(selected.user)
      .then(data => { if (active) setProfile(data); })
      .catch(reason => { if (active) setProfileError(reason instanceof Error ? reason.message : String(reason)); });
    return () => { active = false; };
  }, [selected]);

  const counts = stats?.counts;
  const repoUrl = stats?.repository || 'https://github.com/klever-lab/argument-arena';

  return (
    <div className="arena-page">
      <div className="collection-navigation">
        <div className="collection-tabs" role="group" aria-label="Argument Arena views">
          <button type="button" aria-pressed={tab === 'standings'} className={tab === 'standings' ? 'active' : ''} onClick={() => setTab('standings')}>
            Standings<span>{stats?.leaderboard.length ?? 0}</span>
          </button>
          <button type="button" aria-pressed={tab === 'matches'} className={tab === 'matches' ? 'active' : ''} onClick={() => setTab('matches')}>
            Recent debates<span>{stats?.recent_matches.length ?? 0}</span>
          </button>
        </div>
        <button type="button" className="button quiet help-button" onClick={refresh} disabled={loading}>
          <RefreshCw size={15} aria-hidden="true" focusable="false" />Refresh
        </button>
        <a className="button quiet help-button" href={repoUrl} target="_blank" rel="noopener noreferrer">
          Repository<ArrowUpRight size={14} aria-hidden="true" focusable="false" />
        </a>
        <button type="button" className="button quiet help-button" aria-haspopup="dialog" onClick={onHelp}>
          <CircleHelp size={16} aria-hidden="true" focusable="false" />Help
        </button>
      </div>

      {error && (
        <div className="empty-state">
          <h2>Argument Arena stats unavailable</h2>
          <p role="alert">{error}</p>
        </div>
      )}

      {!error && loading && !stats && (
        <div className="empty-state">
          <h2>Argument Arena</h2>
          <p role="status">Loading live debate standings and activity…</p>
        </div>
      )}

      {!error && stats && !stats.available && (
        <div className="empty-state">
          <h2>Argument Arena</h2>
          <p>
            Argument Arena is the KLEVER Discord debate and reasoning practice bot. Live stats are
            currently offline; start a debate or practice fallacies in Discord with{' '}
            <code>/start</code>, <code>/match</code>, <code>/train</code>, and{' '}
            <code>/leaderboard</code>.
          </p>
        </div>
      )}

      {!error && stats?.available && counts && (
        <>
          <section className="arena-metrics" aria-label="Argument Arena summary">
            <div className="arena-metric"><span className="arena-metric-label">Total debates</span><strong className="mono">{counts.total}</strong></div>
            <div className="arena-metric"><span className="arena-metric-label">Active / LFG</span><strong className="mono">{counts.active + counts.lfg}</strong></div>
            <div className="arena-metric"><span className="arena-metric-label">Completed</span><strong className="mono">{counts.closed}</strong></div>
            <div className="arena-metric"><span className="arena-metric-label">Rated</span><strong className="mono">{counts.rated}</strong></div>
            <div className="arena-metric"><span className="arena-metric-label">Chess clock</span><strong className="mono">{counts.chess_clock}</strong></div>
          </section>

          {tab === 'standings' ? (
            stats.leaderboard.length === 0 ? (
              <div className="empty-state">
                <h2>No rated standings yet</h2>
                <p>Completed ranked debates in Argument Arena appear here automatically.</p>
              </div>
            ) : (
              <div className="table-wrap">
                <table className="collection-table arena-table">
                  <thead>
                    <tr>
                      <th>Rank</th>
                      <th>Debater</th>
                      <th>Elo</th>
                      <th>W–L–D</th>
                      <th>Forfeits</th>
                      <th>Matches</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.leaderboard.map(entry => (
                      <tr key={entry.user}>
                        <td className="number-cell">#{entry.rank}</td>
                        <td className="primary-cell">
                          <button type="button" className="item-title" onClick={() => setSelected(entry)}>
                            {entry.display_name}
                          </button>
                        </td>
                        <td className="number-cell">{entry.rating.toFixed(1)}</td>
                        <td className="number-cell">{entry.wins}–{entry.losses}–{entry.draws}</td>
                        <td className="number-cell">{entry.forfeits}</td>
                        <td className="number-cell">{entry.matches}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : (
            stats.recent_matches.length === 0 ? (
              <div className="empty-state">
                <h2>No debates recorded yet</h2>
                <p>Open a debate in Discord with <code>/start</code> to see it appear here.</p>
              </div>
            ) : (
              <div className="table-wrap">
                <table className="collection-table arena-table">
                  <thead>
                    <tr>
                      <th>Claim / Topic</th>
                      <th>State</th>
                      <th>Participants</th>
                      <th>Outcome</th>
                      <th>Turns</th>
                      <th>Format</th>
                      <th>Opened</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.recent_matches.map(match => (
                      <tr key={match.id}>
                        <td className="primary-cell">{match.topic}</td>
                        <td>{match.state}</td>
                        <td>{match.players.join(' vs ')}</td>
                        <td>{match.outcome ? `${match.outcome}${match.winner ? ` · ${match.winner}` : ''}` : '—'}</td>
                        <td className="number-cell">{match.turns}</td>
                        <td>{[match.rated ? 'Ranked' : 'Casual', match.chess_clock ? 'Chess clock' : null].filter(Boolean).join(' · ')}</td>
                        <td className="number-cell">{formatDate(match.created)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}
        </>
      )}

      {selected && (
        <Dialog title={selected.display_name} onClose={() => setSelected(null)}>
          <div className="dialog-body collection-info">
            <p className="muted">Competitive Elo: <strong className="mono">{selected.rating.toFixed(1)}</strong> · Record: <strong className="mono">{selected.wins}–{selected.losses}–{selected.draws}</strong></p>
            {profileError && <p role="alert">{profileError}</p>}
            {!profile && !profileError && <p role="status">Loading public match history…</p>}
            {profile && (
              <>
                <p className="muted">
                  {profile.profile_visibility === 'public'
                    ? `Public opted-in profile (${profile.profile?.sample_matches ?? 0} opted-in matches).`
                    : 'Generated profile insights are private; only public managed-match records are shown.'}
                </p>
                {profile.matches.length > 0 && (
                  <table>
                    <thead><tr><th>Topic</th><th>State</th><th>Outcome</th></tr></thead>
                    <tbody>
                      {profile.matches.slice(0, 10).map(item => (
                        <tr key={item.match}>
                          <td>{item.topic || 'Awaiting claim'}</td>
                          <td>{item.state}</td>
                          <td>{item.outcome ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </>
            )}
          </div>
        </Dialog>
      )}
    </div>
  );
}
