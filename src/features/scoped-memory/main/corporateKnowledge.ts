import type {
  KnowledgeCitation,
  KnowledgeDocument,
  KnowledgeRequest,
  KnowledgeResult,
} from '../contracts';

export interface KnowledgeScope {
  organization: string;
  team?: string;
}
/** The adapter obtains the authenticated source session from the host. It must apply
 * both the requested collection boundary and the current source ACL inside each query. */
export interface CorporateKnowledgeConnector {
  readonly canonicalOrigin: string;
  authorizedSession(scope: KnowledgeScope): Promise<{
    searchVisible(query: string): Promise<KnowledgeCitation[]>;
    readVisible(id: string): Promise<KnowledgeDocument | null>;
  } | null>;
}

function canonicalCitation(result: KnowledgeCitation, origin: string): KnowledgeCitation {
  const url = new URL(result.url);
  if (url.protocol !== 'https:' || url.username || url.password || url.origin !== origin)
    throw new Error('Invalid source link.');
  return { id: result.id, title: result.title, url: url.href };
}

export async function lookupKnowledge(
  connector: CorporateKnowledgeConnector | undefined,
  organization: string,
  team: string,
  request: KnowledgeRequest
): Promise<KnowledgeResult> {
  if (request.scope !== 'team' && request.scope !== 'organization')
    throw new Error('Invalid knowledge scope.');
  if (!connector) return { connected: false };
  const session = await connector.authorizedSession(
    request.scope === 'team' ? { organization, team } : { organization }
  );
  if (!session) throw new Error('Knowledge access unavailable.');
  if (
    request.action === 'search' &&
    typeof request.query === 'string' &&
    request.query.trim() &&
    request.query.length <= 1024
  ) {
    const hits = await session.searchVisible(request.query.trim());
    return {
      connected: true,
      citations: hits.slice(0, 50).map((hit) => canonicalCitation(hit, connector.canonicalOrigin)),
    };
  }
  if (request.action === 'read' && typeof request.id === 'string' && request.id.length <= 1024) {
    const doc = await session.readVisible(request.id);
    if (!doc || doc.id !== request.id) throw new Error('Source unavailable or access revoked.');
    return {
      connected: true,
      citations: [],
      document: {
        ...canonicalCitation(doc, connector.canonicalOrigin),
        text: doc.text.slice(0, 32000),
      },
    };
  }
  throw new Error('Invalid knowledge request.');
}
