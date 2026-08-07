export type NaukriRecommendedCluster = {
  tabName: string;
  clusterId: string;
};

/** UI tab label → jrecom clusterId (from recommendedClusters payload). */
export const NAUKRI_RECOMMENDED_CLUSTERS: NaukriRecommendedCluster[] = [
  { tabName: 'Applies', clusterId: 'apply' },
  { tabName: 'Profile', clusterId: 'profile' },
  { tabName: 'Preferences', clusterId: 'preference' },
  { tabName: 'You might like', clusterId: 'similar_jobs' },
];

export function clusterNameFromId(clusterId?: string): string | undefined {
  if (!clusterId) {
    return undefined;
  }
  return NAUKRI_RECOMMENDED_CLUSTERS.find((c) => c.clusterId === clusterId)
    ?.tabName;
}

export function parseNaukriClusterFromNotes(
  notes?: string | null,
): string | undefined {
  if (!notes) {
    return undefined;
  }
  const match = notes.match(/\bnaukriCluster=([a-z_]+)\b/i);
  return match?.[1]?.toLowerCase();
}

export function formatNaukriClusterNote(clusterId: string): string {
  return `naukriCluster=${clusterId}`;
}
