import type { AnalyzeRequest, AnalyzeResponse, FeedbackRequest, HealthResponse, ImagePayload, Platform } from './types';

export type ExtMessage =
  | { type: 'ANALYZE'; payload: AnalyzeRequest }
  | { type: 'FEEDBACK'; payload: FeedbackRequest }
  | { type: 'HEALTH' }
  | { type: 'FETCH_IMAGE'; url: string; platform: Platform }
  | { type: 'TAB_ACTION'; action: ContentMessage };

export type SelectionMode = 'latest' | 'custom';

export type ContentMessage =
  | { type: 'GET_LATEST_MESSAGE' }
  /** Tick / untick a collected message on the chat page (same as its green circle). */
  | { type: 'SET_MESSAGE_INCLUDED'; id: string; included: boolean }
  /** Switch between auto-selecting the latest 10 messages (scan line) and manual ticking (circles, no line). */
  | { type: 'SET_SELECTION_MODE'; mode: SelectionMode };

export type LiveMessageUpdate =
  | {
      type: 'LATEST_MESSAGE_UPDATED';
      platform: Platform;
      /** Opaque local counter for the open conversation (never sent to server). */
      conversationId?: string;
    }
  | {
      type: 'CONVERSATION_CHANGED';
      platform: Platform;
      conversationId?: string;
    };

export type LatestMessageReply =
  | {
      ok: true; platform: Platform; hasMessage: boolean;
      text: string; links: string[]; images: ImagePayload[];
      /** Active selection mode on the chat page ('latest' = scan line, 'custom' = tick circles). */
      selectionMode?: SelectionMode;
      /** Opaque local identifier for the currently open conversation in this tab. */
      conversationId?: string;
      /** Number of ticked messages collected from the green line down. */
      count?: number;
      textTruncated?: boolean;
      /** Messages left unticked because their text goes over MAX_TEXT_LENGTH. */
      overLimit?: number;
      /** All messages below the line, including unticked ones. */
      total?: number;
      /** Id of the chat message each image / link came from, in the same order as `images` / `links`. */
      imageIds?: string[];
      linkIds?: string[];
    }
  | { ok: false; reason?: string };

export type FetchImageReply = { ok: true; image: ImagePayload } | { ok: false };

export type AnalyzeReply =
  | { ok: true; result: AnalyzeResponse; cached: boolean; contentHash: string }
  | { ok: false; error: string; status: number };

export type HealthReply = { ok: true; health: HealthResponse } | { ok: false; error: string };
export type FeedbackReply = { ok: boolean };
