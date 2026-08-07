import {
  clusterNameFromId,
  formatNaukriClusterNote,
  parseNaukriClusterFromNotes,
} from './naukri-recommended-tabs';

describe('naukri-recommended-tabs', () => {
  it('maps cluster ids to UI tab names', () => {
    expect(clusterNameFromId('apply')).toBe('Applies');
    expect(clusterNameFromId('profile')).toBe('Profile');
    expect(clusterNameFromId('preference')).toBe('Preferences');
    expect(clusterNameFromId('similar_jobs')).toBe('You might like');
  });

  it('round-trips cluster notes used on queued apply items', () => {
    expect(formatNaukriClusterNote('profile')).toBe('naukriCluster=profile');
    expect(parseNaukriClusterFromNotes('naukriCluster=profile')).toBe('profile');
    expect(
      parseNaukriClusterFromNotes('other text naukriCluster=similar_jobs'),
    ).toBe('similar_jobs');
    expect(parseNaukriClusterFromNotes(undefined)).toBeUndefined();
  });
});
