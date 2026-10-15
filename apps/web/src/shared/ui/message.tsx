import { message } from "antd";
import { useEffect, useRef } from "react";
import { ApiError } from "../api/client";

/**
 * 允许把后端 detail 原样拼进 toast 的业务码白名单。
 *
 * 后端 detail 可能是内部错误消息（堆栈片段、SQL、配置路径、第三方返回体），
 * 直接 toast 给终端用户既无意义也有信息泄露风险。只有这几类「面向用户、
 * 文案安全」的业务码才透传 detail；其余只显示 fallback + traceId 供客服排查。
 */
const USER_SAFE_DETAIL_CODES: ReadonlySet<string> = new Set([
  "VALIDATION_FAILED",
  "INVALID_CREDENTIALS",
  "FORBIDDEN",
  "NOT_FOUND",
  "RATE_LIMITED",
  "ARTIFACT_NOT_SCANNED",
  "VERSION_ALREADY_EXISTS",
  "UNSIGNED_ARTIFACT_REQUIRES_CONFIRMATION",
  "LOGIN_RATE_LIMITED",
  "LOGIN_REPLAY_DETECTED",
]);

export function getMessageContent(cause: unknown, fallback: string): string {
  if (cause instanceof ApiError) {
    const parts: string[] = [fallback];
    if (cause.detail !== undefined && USER_SAFE_DETAIL_CODES.has(cause.code)) {
      parts.push(cause.detail);
    }
    if (cause.traceId !== undefined) {
      parts.push(`(traceId: ${cause.traceId})`);
    }
    return parts.join("：");
  }
  // 非 ApiError（本地 JS Error / 字符串）：保留旧行为，但不附带 traceId。
  const detail =
    cause instanceof Error
      ? cause.message
      : typeof cause === "string"
        ? cause
        : "";
  return detail ? `${fallback}：${detail}` : fallback;
}

export function showErrorMessage(cause: unknown, fallback: string): void {
  void message.error(getMessageContent(cause, fallback));
}

export function showWarningMessage(content: string): void {
  void message.warning(content);
}

export function showSuccessMessage(content: string): void {
  void message.success(content);
}

interface MessageNoticeProps {
  active?: boolean;
  content: string;
}

function useMessageNotice(
  active: boolean,
  content: string,
  notify: (content: string) => void,
): void {
  const lastContent = useRef<string | null>(null);

  useEffect(() => {
    if (!active) {
      lastContent.current = null;
      return;
    }
    if (lastContent.current === content) {
      return;
    }
    lastContent.current = content;
    notify(content);
  }, [active, content, notify]);
}

export interface MessageErrorProps {
  active?: boolean;
  cause: unknown;
  title: string;
}

export function MessageError({
  active = true,
  cause,
  title,
}: MessageErrorProps): null {
  const content = getMessageContent(cause, title);
  useMessageNotice(active && cause != null, content, (value) => {
    void message.error(value);
  });
  return null;
}

export function MessageWarning({
  active = true,
  content,
}: MessageNoticeProps): null {
  useMessageNotice(active, content, showWarningMessage);
  return null;
}
