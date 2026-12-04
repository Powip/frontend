import { useEffect, useMemo, useState } from "react";
import type { SunatProfile } from "../models/sunat-profile";
import {
  getActiveIssuers,
  getDefaultIssuer,
  getIssuerBlockReason,
  type IssuerBlockReason,
} from "../utils/issuers";
import { useSunatProfiles } from "./use-sunat-profiles";

export interface IssuerSelection {
  profiles: SunatProfile[];
  /** Active profiles the user can pick from (default first). */
  issuers: SunatProfile[];
  selected: SunatProfile | undefined;
  selectIssuer: (profileId: string) => void;
  /** Why the selected RUC can't emit right now, if it can't. */
  blockReason: IssuerBlockReason | null;
  isMultiRuc: boolean;
  isLoading: boolean;
  /** The RUC comes from the order («Facturar con») and can't be changed here. */
  locked: boolean;
}

interface IssuerSelectionOptions {
  /**
   * `preferredProfileId` is the RUC the order bills with: it is used as is,
   * even if inactive (then blocked), and never replaced by another RUC.
   */
  locked?: boolean;
}

/**
 * RUC chosen to emit with. Starts on `preferredProfileId` (the RUC picked
 * in the facturación bar) and falls back to the default profile; resets
 * every time the modal opens. With `locked`, the RUC is the order's one.
 */
export function useIssuerSelection(
  preferredProfileId: string | undefined,
  isOpen: boolean,
  { locked = false }: IssuerSelectionOptions = {},
): IssuerSelection {
  const { data: profiles = [], isLoading } = useSunatProfiles();
  const issuers = useMemo(() => getActiveIssuers(profiles), [profiles]);
  const [selectedId, setSelectedId] = useState<string | undefined>();

  useEffect(() => {
    if (!isOpen || locked) {
      return;
    }

    const preferred = issuers.find((issuer) => issuer.id === preferredProfileId);
    setSelectedId((preferred ?? getDefaultIssuer(profiles))?.id);
  }, [isOpen, locked, preferredProfileId, issuers, profiles]);

  if (locked) {
    const selected = preferredProfileId
      ? profiles.find((profile) => profile.id === preferredProfileId)
      : getDefaultIssuer(profiles);
    const notFound = Boolean(preferredProfileId) && !selected && !isLoading;

    return {
      profiles,
      issuers,
      selected,
      selectIssuer: () => undefined,
      blockReason: notFound ? "not-found" : selected ? getIssuerBlockReason(selected) : null,
      isMultiRuc: issuers.length > 1,
      isLoading,
      locked: true,
    };
  }

  const selected = issuers.find((issuer) => issuer.id === selectedId);

  return {
    profiles,
    issuers,
    selected,
    selectIssuer: setSelectedId,
    blockReason: selected ? getIssuerBlockReason(selected) : null,
    isMultiRuc: issuers.length > 1,
    isLoading,
    locked: false,
  };
}
