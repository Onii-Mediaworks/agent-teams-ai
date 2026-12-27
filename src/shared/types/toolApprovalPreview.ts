/** Exact pending approval identity and its requested preview target. */
export interface ToolApprovalFileReadRequest {
  teamName: string;
  runId: string;
  requestId: string;
  filePath: string;
}
