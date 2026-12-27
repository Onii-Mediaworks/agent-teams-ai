import type { ToolApprovalFileContent } from '@shared/types';

export interface ToolApprovalFileReaderPort {
  read(filePath: string): Promise<ToolApprovalFileContent>;
}
