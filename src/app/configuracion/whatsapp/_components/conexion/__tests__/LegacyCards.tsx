import { useEffect, useState } from "react";
import {
  WHATSAPP_CONNECTION_TYPES,
  WHATSAPP_PERMISSION_CODES,
} from "@/features/whatsapp/enums/whatsapp.enums";
import type { WhatsAppTestRun } from "@/features/whatsapp/models/connection.model";
import { resolveTestProgress } from "@/features/whatsapp/utils/connection.util";
import {
  combineBlockReasons,
  getPermissionBlockReason,
} from "@/features/whatsapp/utils/whatsapp-permissions.util";
import { AssistedQueueSection } from "../AssistedQueueSection";
import { ConnectedNumberSection } from "../ConnectedNumberSection";
import { CONNECTION_PENDING_REASON } from "../connection-types";
import { ContingencySection } from "../ContingencySection";
import type { ConnectionViewProps } from "../ConnectionView";
import { MessagingCostSection } from "../MessagingCostSection";
import { TestMessageSection } from "../TestMessageSection";

const PENDING = { kind: "pending-integration" } as const;

/**
 * Las cards que el mockup v16_3 no trae (Número conectado, mensaje de prueba, contingencia,
 * envío asistido y costo) ya no salen en la pantalla. Siguen en el código; este armado las
 * prueba tal como estaban para poder volver a ubicarlas.
 */
export function LegacyCards({
  stores,
  storeId,
  now,
  canManage,
  effectivePermissions,
  account,
  templates = PENDING,
  testRun: initialTestRun = null,
  contingency = PENDING,
  agents,
  assistedQueue = PENDING,
  pricing = PENDING,
  usage = PENDING,
  mutations,
  onRetry,
}: ConnectionViewProps) {
  const store = stores.find((item) => item.id === storeId);
  const [testRun, setTestRun] = useState<WhatsAppTestRun | null>(initialTestRun);
  const refreshTest = mutations.refreshTest;
  const testInProgress =
    !!testRun?.messageId && resolveTestProgress(testRun, now).kind === "in-progress";
  useEffect(() => {
    if (!refreshTest || !testInProgress || !testRun?.messageId) return;
    const messageId = testRun.messageId;
    let cancelled = false;
    const timer = window.setInterval(() => {
      refreshTest(messageId)
        .then((next) => {
          if (!cancelled) setTestRun(next);
        })
        .catch(() => undefined);
    }, 2000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [refreshTest, testInProgress, testRun?.messageId]);
  if (!store) return null;

  const connectionPermission = getPermissionBlockReason(
    effectivePermissions,
    WHATSAPP_PERMISSION_CODES.CONNECTION,
  );
  const pending = (handler: unknown) => (handler ? null : CONNECTION_PENDING_REASON);
  const accountData = account.kind === "ready" ? account.data : null;
  const isAppOnly = accountData?.connectionType === WHATSAPP_CONNECTION_TYPES.APP_MANUAL;
  const appOnlyPhone = isAppOnly ? accountData.phone : null;

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 items-start gap-5 min-[1050px]:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <ConnectedNumberSection
          key={`number-${store.id}`}
          storeName={store.name}
          account={account}
          now={now}
          blockedReason={combineBlockReasons(
            pending(mutations.refresh && mutations.disconnect),
            connectionPermission,
          )}
          mutations={mutations}
          onConnect={() => undefined}
          onRetry={onRetry}
        />
        {!isAppOnly && (
          <TestMessageSection
            key={`test-${store.id}`}
            accountId={accountData?.id ?? null}
            templates={templates}
            storeId={store.id}
            testRun={testRun}
            now={now}
            blockedReason={combineBlockReasons(pending(mutations.sendTest), connectionPermission)}
            sendTest={mutations.sendTest}
            onTestStarted={setTestRun}
          />
        )}
      </div>
      <ContingencySection
        settings={contingency}
        agents={agents}
        storeKey={store.id}
        canEdit={canManage}
        blockedReason={combineBlockReasons(
          pending(mutations.saveContingency),
          connectionPermission,
        )}
        onSave={mutations.saveContingency}
        onRetry={onRetry}
        aside={
          <AssistedQueueSection
            key={`assisted-${store.id}`}
            queue={assistedQueue}
            contingencyActive={
              contingency.kind === "ready" ? (contingency.data?.active ?? null) : null
            }
            blockedReason={combineBlockReasons(
              pending(mutations.markAssistedSent),
              getPermissionBlockReason(effectivePermissions, WHATSAPP_PERMISSION_CODES.REPLY),
            )}
            mutations={mutations}
            appOnlyPhone={appOnlyPhone}
            onRetry={onRetry}
          />
        }
      />
      <MessagingCostSection pricing={pricing} usage={usage} now={now} onRetry={onRetry} />
    </div>
  );
}
