export type OcrStatus = "pending" | "processing" | "done" | "error";

export type KnowledgeDoc = {
  id: string;
  user_id: string;
  business_id: string;
  /** null = conocimiento del negocio (lo ven todos los agentes). */
  agent_id: string | null;
  filename: string;
  file_type: string;
  file_size: number | null;
  file_path: string;
  ocr_status: OcrStatus;
  ocr_text: string | null;
  okf_content: OkfDocument | null;
  created_at: string;
};

export type OkfEntry = {
  id: string;
  title: string;
  content: string;
  summary?: string;
  source: string;
  category?: string;
  tags?: string[];
  confidence?: number;
  metadata?: Record<string, unknown>;
};

export type OkfDocument = {
  format: "open-knowledge-format";
  version: "1.0";
  document: {
    id: string;
    title: string;
    source: string;
    extracted_at: string;
    total_entries: number;
  };
  entries: OkfEntry[];
};

export type KnowledgeContext = {
  business_type: string;
  business_name: string;
  description: string;
  services: string[];
  target_clients: string[];
  value_proposition: string;
  okf_entries: OkfEntry[];
};
