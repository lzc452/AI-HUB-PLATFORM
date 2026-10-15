import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button, Result, Typography, message as antdMessage } from "antd";

const { Text, Paragraph } = Typography;

interface ErrorBoundaryProps {
  children: ReactNode;
  /** 渲染层兜底时展示的标题，便于区分「整站崩溃」与「局部模块崩溃」。 */
  title?: string;
}

interface ErrorBoundaryState {
  error: Error | null;
  traceId: string | null;
}

/**
 * 渲染期错误兜底。
 *
 * 此前全项目零 ErrorBoundary：任一页面组件在渲染时抛错（大量 as 断言、
 * 非空断言、hook 顺序问题）都会导致整站白屏，只能靠用户硬刷新恢复。
 * 对审核工作台这类关键页面，白屏意味着审核员完全无法工作。
 *
 * 生产环境：只显示 traceId（随日志上报），不直接展示 error.message——
 * 后者可能含路由参数、接口路径、内部字段名，对用户无意义且有信息泄露风险。
 * 开发环境：保留 error.message 便于调试。详细 stack 始终 console.error。
 */
export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  public constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { error: null, traceId: null };
  }

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    // 生成一个短 traceId，供用户报障时给到客服；与后端日志 traceId 体系解耦，
    // 这里只是前端崩溃现场的关联 ID。
    const traceId =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID().slice(0, 8)
        : Math.random().toString(36).slice(2, 10);
    return { error, traceId };
  }

  public override componentDidCatch(error: Error, info: ErrorInfo): void {
    // 渲染期错误必须留痕：既便于本地定位，也避免静默失败无人知晓。
    console.error(
      JSON.stringify({
        level: "error",
        msg: "react render error",
        traceId: this.state.traceId,
        error: error.message,
        stack: error.stack,
        componentStack: info.componentStack ?? null,
      }),
    );
  }

  private readonly handleReload = () => {
    window.location.reload();
  };

  private readonly handleReset = () => {
    this.setState({ error: null, traceId: null });
  };

  private readonly handleCopyTraceId = async () => {
    const { traceId } = this.state;
    if (traceId === null) return;
    try {
      await navigator.clipboard.writeText(traceId);
      antdMessage.success("错误 ID 已复制");
    } catch {
      antdMessage.info(`错误 ID：${traceId}`);
    }
  };

  public override render(): ReactNode {
    const { error, traceId } = this.state;
    if (error === null) return this.props.children;

    const isProd = import.meta.env.PROD;

    return (
      <Result
        status="error"
        title={
          isProd
            ? `页面渲染出错${traceId ? `，错误 ID：${traceId}` : ""}`
            : this.props.title ?? "页面渲染出错"
        }
        subTitle={
          isProd
            ? "当前页面遇到异常，其余功能不受影响。可尝试重新加载；若问题持续，请把错误 ID 反馈给管理员。"
            : "当前页面遇到异常，其余功能不受影响。可尝试重新加载；若问题持续，请将下方错误信息反馈给管理员。"
        }
        extra={[
          <Button key="reload" type="primary" onClick={this.handleReload}>
            重新加载页面
          </Button>,
          <Button key="reset" onClick={this.handleReset}>
            重试
          </Button>,
          ...(isProd && traceId
            ? [
                <Button
                  key="copy"
                  onClick={this.handleCopyTraceId}
                >
                  复制错误 ID
                </Button>,
              ]
            : []),
        ]}
      >
        {!isProd && (
          <>
            <Paragraph>
              <Text type="secondary" style={{ fontSize: 12 }}>
                错误信息（开发环境可见，生产已隐藏）：
              </Text>
            </Paragraph>
            <Paragraph>
              <Text code style={{ fontSize: 12, wordBreak: "break-all" }}>
                {error.message}
              </Text>
            </Paragraph>
          </>
        )}
      </Result>
    );
  }
}
