"use client";

import * as React from "react";

import {
  BuildingIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  GlobeIcon,
  KeyRoundIcon,
  LayoutDashboardIcon,
  LinkIcon,
  type LucideIcon,
  NetworkIcon,
  PencilIcon,
  PlugIcon,
  PlusIcon,
  RadioIcon,
  RefreshCwIcon,
  SearchIcon,
  Trash2Icon,
} from "lucide-react";
import { toast } from "sonner";

import { AssetDslSearch } from "@/components/asset-dsl-search";
import { CONSOLE_TABLE_CLASS, LINE_TAB_CLASS, LINE_TABS_LIST_CLASS, TabCount } from "@/components/console-ui";
import { PageTitle } from "@/components/page-title";
import { ScopeTextEditor } from "@/components/scope-text-editor";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useQueryState } from "@/hooks/use-query-state";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import { parseCompanyScopeText } from "@/lib/company-scope";
import { httpHref } from "@/lib/http-href";
import { httpStatusTone } from "@/lib/status";
import type { Asset, Company, CompanyScopeRule } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useActiveCompanyID } from "@/stores/company/company-store";

import { assetsPageReducer, initialAssetsPageState } from "./_state/assets-page.reducer";

const METHOD_COLOR: Record<string, string> = {
  GET: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
  POST: "bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300",
  PUT: "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
  PATCH: "bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300",
  DELETE: "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300",
  HEAD: "bg-purple-100 text-purple-700 dark:bg-purple-500/15 dark:text-purple-300",
  OPTIONS: "bg-slate-100 text-slate-600 dark:bg-slate-500/15 dark:text-slate-300",
};

function MethodBadge({ method }: { method: string }) {
  const m = method.toUpperCase();
  return (
    <span
      className={cn(
        "inline-block rounded-md px-2 py-1 font-mono text-[11px] font-semibold leading-none",
        METHOD_COLOR[m] ?? "bg-muted text-muted-foreground",
      )}
    >
      {m || "—"}
    </span>
  );
}

const PAGE_SIZES = [25, 50, 100, 200];

const TABS: { key: string; label: string; icon: LucideIcon }[] = [
  { key: "company", label: t("Companies"), icon: BuildingIcon },
  { key: "root_domain", label: t("Root domains"), icon: GlobeIcon },
  { key: "ip", label: "IP", icon: RadioIcon },
  { key: "subdomain", label: t("Subdomains"), icon: NetworkIcon },
  { key: "app", label: t("Apps"), icon: LayoutDashboardIcon },
  { key: "service", label: t("Services"), icon: PlugIcon },
  { key: "endpoint", label: t("Endpoints"), icon: LinkIcon },
];
const TAB_KEYS = TABS.map((item) => item.key);

export default function AssetsPage() {
  // The sidebar's company switcher narrows the data tabs to that company.
  const companyId = useActiveCompanyID();
  const [urlTab, setUrlTab] = useQueryState("tab", "company", TAB_KEYS);
  const [state, dispatch] = React.useReducer(assetsPageReducer, urlTab, (initialTab) => ({
    ...initialAssetsPageState,
    filters: { ...initialAssetsPageState.filters, tab: initialTab },
  }));
  React.useEffect(() => {
    dispatch({ type: "tabChanged", tab: urlTab });
  }, [urlTab]);
  const tab = urlTab;
  // On narrow screens the tab strip scrolls sideways; keep the active tab in view.
  const tabStripRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const strip = tabStripRef.current;
    const active = strip?.querySelector<HTMLElement>(`[data-tab="${tab}"]`);
    if (!strip || !active) return;
    const box = strip.getBoundingClientRect();
    const item = active.getBoundingClientRect();
    if (item.left < box.left || item.right > box.right) {
      strip.scrollLeft += item.left - box.left - 16;
    }
  }, [tab]);
  const { query } = state.filters;
  const { page, size } = state.pagination;
  const { items: rows, total, loading, loaded } = state.list;
  const { rowsTab, dslError, refreshKey } = state.listInfo;
  const { companies, counts } = state.meta;
  const assetsRequestRef = React.useRef(0);

  // asset selection & delete
  const selected = state.selection;
  const { ids: deleteIds, open: deleteOpen, deleting } = state.assetDelete;

  // company delete
  const {
    target: companyDeleteTarget,
    deleteAssets: companyDeleteAssets,
    deleting: companyDeleting,
  } = state.companyDelete;

  // Stable callbacks with the setter signatures the children expect.
  const setQuery = React.useCallback((q: string) => dispatch({ type: "queryChanged", query: q }), []);
  const setPage = React.useCallback(
    (p: React.SetStateAction<number>) => dispatch({ type: "pageChanged", page: p }),
    [],
  );
  const setSize = React.useCallback(
    (n: React.SetStateAction<number>) => dispatch({ type: "pageSizeChanged", size: n }),
    [],
  );

  // Companies + per-type counts (tab badges) — loaded on demand, no background polling.
  const loadMeta = React.useCallback(() => {
    api
      .companies()
      .then((c) => dispatch({ type: "companiesLoaded", companies: c }))
      .catch(() => {
        /* Keep the last successful company snapshot on a transient failure. */
      });
    api
      .assetCounts()
      .then((c) => dispatch({ type: "countsLoaded", counts: c }))
      .catch(() => {
        /* Keep the last successful counters on a transient failure. */
      });
  }, []);

  // Manual refresh: reload counts/companies and re-fetch the current page.
  const refresh = React.useCallback(() => {
    loadMeta();
    dispatch({ type: "refreshRequested" });
  }, [loadMeta]);

  const confirmDelete = async () => {
    dispatch({ type: "assetDeleteStarted" });
    try {
      const res = await api.deleteAssets(deleteIds);
      toast.success(t("Deleted {count} assets", { count: res.deleted }));
      dispatch({ type: "selection/cleared" });
      refresh();
    } catch (e) {
      toast.error(t("Delete failed: {error}", { error: String((e as Error)?.message ?? e) }));
    } finally {
      dispatch({ type: "assetDeleteFinished" });
    }
  };

  const confirmDeleteCompany = async () => {
    if (!companyDeleteTarget) return;
    dispatch({ type: "companyDeleteStarted" });
    try {
      const res = await api.deleteCompany(companyDeleteTarget.id, companyDeleteAssets);
      const msg =
        companyDeleteAssets && res.assets_deleted > 0
          ? t("Company deleted, along with {count} assets", { count: res.assets_deleted })
          : t("Company deleted");
      toast.success(msg);
      refresh();
    } catch (e) {
      toast.error(t("Delete failed: {error}", { error: String((e as Error)?.message ?? e) }));
    } finally {
      dispatch({ type: "companyDeleteFinished" });
    }
  };

  React.useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  // Switching tabs resets query + page + selection, and tab, size and query changes reset the page,
  // inside the reducer. The company switcher lives outside it, so its page reset stays here.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a company change intentionally resets server pagination.
  React.useEffect(() => dispatch({ type: "pagination/pageChanged", page: 0 }), [companyId]);

  const dslMode = query.trim() !== "";

  // Server-side paginated page loader for the active data tab (company tab excluded).
  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshKey is an explicit manual-reload trigger.
  React.useEffect(() => {
    if (tab === "company") return;
    const request = ++assetsRequestRef.current;
    const dsl = query.trim();
    dispatch({ type: "list/loadStarted" });
    const offset = page * size;
    const run = async () => {
      try {
        const r = dsl
          ? await api.searchAssets(dsl, tab, size, offset, companyId)
          : await api.assets(tab, size, offset, companyId);
        if (assetsRequestRef.current !== request) return;
        dispatch({ type: "listLoaded", tab, rows: r.assets, total: r.total });
      } catch (e) {
        if (assetsRequestRef.current !== request) return;
        dispatch({ type: "listLoadFailed", tab, error: String((e as Error)?.message ?? e) });
      } finally {
        if (assetsRequestRef.current === request) {
          dispatch({ type: "list/loadFinished" });
        }
      }
    };
    const tid = setTimeout(run, dsl ? 400 : 0);
    return () => {
      clearTimeout(tid);
      if (assetsRequestRef.current === request) assetsRequestRef.current++;
    };
  }, [tab, page, size, query, refreshKey, companyId]);

  React.useEffect(() => {
    if (tab === "company") return;
    const lastPage = Math.max(0, Math.ceil(total / size) - 1);
    if (page > lastPage) setPage(lastPage);
  }, [page, size, tab, total, setPage]);

  const companyById = React.useMemo(() => {
    const m = new Map<number, string>();
    for (const c of companies) m.set(c.id, c.name);
    return m;
  }, [companies]);

  const companyName = (id?: number) => (id ? (companyById.get(id) ?? "") : "");

  const [companySearch, setCompanySearch] = React.useState("");
  const shownCompanies = React.useMemo(() => {
    const q = companySearch.trim().toLowerCase();
    if (!q) return companies;
    return companies.filter(
      (c) => c.name.toLowerCase().includes(q) || (c.scope ?? []).some((s) => s.raw.toLowerCase().includes(q)),
    );
  }, [companies, companySearch]);

  const tabCounts: Record<string, number> = { ...counts, company: companies.length };
  const totalAssets = Object.values(counts).reduce((a, b) => a + b, 0);

  // rows are already the current server-side page.
  const tabData = (type: string): Asset[] => (rowsTab === type ? rows : []);
  const currentRows = tabData(tab);
  const slice = <T,>(list: T[]) => list;

  const searchBox = (
    <AssetDslSearch
      query={query}
      onChange={setQuery}
      loading={loading}
      error={dslError}
      count={dslMode ? total : undefined}
      className="w-full sm:max-w-lg"
      inputClassName="h-10 rounded-[11px] pl-9 text-[13px]"
    />
  );

  return (
    <div className="flex h-[calc(100vh-7.25rem)] min-h-0 flex-col gap-4 md:gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3.5">
        <div className="min-w-0">
          <PageTitle>{t("Assets")}</PageTitle>
          <p className="mt-2 text-[14.5px] text-muted-foreground">
            {t("Companies, their asset scope, and every asset agents found.")}
          </p>
          <p className="mt-1 text-[13px] text-muted-foreground tabular-nums">
            {t("{count} assets in total", { count: totalAssets })}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2.5">
          {selected.size > 0 && (
            <Button
              variant="destructive"
              className="h-9 rounded-[10px] px-3.5 font-bold text-[13px]"
              onClick={() =>
                dispatch({ type: "assetDeleteChanged", patch: { ids: Array.from(selected) as number[], open: true } })
              }
            >
              <Trash2Icon className="size-3.5" /> {t("Delete selected ({count})", { count: selected.size })}
            </Button>
          )}
          <Button
            variant="outline"
            className="h-9 rounded-[10px] px-3.5 font-bold text-[13px]"
            onClick={refresh}
            disabled={loading}
          >
            <RefreshCwIcon className={cn("size-4", loading && "animate-spin")} /> {t("Refresh")}
          </Button>
          <CompanyDialog onSaved={refresh} />
        </div>
      </div>

      <Tabs
        value={tab}
        onValueChange={(v) => {
          setUrlTab(v);
          dispatch({ type: "tabChanged", tab: v });
        }}
        className="flex min-h-0 flex-1 flex-col gap-4"
      >
        <div ref={tabStripRef} className="shrink-0 overflow-x-auto overflow-y-hidden">
          <TabsList variant="line" className={cn(LINE_TABS_LIST_CLASS, "min-w-max")}>
            {TABS.map((item) => (
              <TabsTrigger key={item.key} value={item.key} data-tab={item.key} className={LINE_TAB_CLASS}>
                <item.icon />
                {item.label}
                <TabCount value={tabCounts[item.key] ?? 0} />
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        {/* Companies */}
        <TabsContent value="company" className="mt-0 flex min-h-0 flex-1 flex-col">
          <Card className="flex min-h-0 flex-col gap-0 overflow-hidden py-0">
            <div className="flex shrink-0 flex-wrap items-center gap-2.5 border-b px-4 py-3.5">
              <InputGroup className="h-10 w-full rounded-[11px] sm:max-w-[300px]">
                <InputGroupInput
                  type="search"
                  value={companySearch}
                  onChange={(event) => setCompanySearch(event.target.value)}
                  placeholder={t("Search company name or scope")}
                  aria-label={t("Search company name or scope")}
                />
                <InputGroupAddon>
                  <SearchIcon aria-hidden="true" />
                </InputGroupAddon>
              </InputGroup>
              <span className="text-[13px] text-muted-foreground tabular-nums">
                {t("{shown} of {total}", { shown: shownCompanies.length, total: companies.length })}
              </span>
            </div>
            <div className={TABLE_SCROLL_CLASS}>
              <Table className={cn(CONSOLE_TABLE_CLASS, "min-w-[44rem]")}>
                <TableHeader className="sticky top-0 z-10">
                  <TableRow>
                    <TableHead>{t("Company")}</TableHead>
                    <TableHead className="w-24 text-right">{t("Assets")}</TableHead>
                    <TableHead>{t("Asset scope")}</TableHead>
                    <TableHead className="w-32 text-right">
                      <span className="sr-only">{t("Actions")}</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shownCompanies.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell>
                        <div className="flex items-center gap-2.5">
                          <CompanyAvatar name={c.name} logo={c.logo} />
                          <span className="font-bold">{c.name}</span>
                        </div>
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">{c.asset_count}</TableCell>
                      <TableCell>
                        {c.scope?.length ? (
                          <div className="flex flex-wrap gap-1.5">
                            {c.scope.map((s, i) => (
                              <span key={i} className={SCOPE_PILL_CLASS}>
                                {s.raw}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-0.5">
                          <EditScopeDialog company={c} onSaved={refresh} />
                          <AppendScopeDialog company={c} onSaved={refresh} />
                          <Button
                            variant="ghost"
                            size="icon"
                            className={cn(ROW_ICON_BUTTON_CLASS, "hover:text-destructive")}
                            title={t("Delete company {name}", { name: c.name })}
                            onClick={() => {
                              dispatch({ type: "companyDeleteRequested", company: c });
                            }}
                            aria-label={t("Delete company {name}", { name: c.name })}
                          >
                            <Trash2Icon className="size-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                  {companies.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={4} className="py-10 text-center text-sm text-muted-foreground">
                        {t(
                          'No companies yet. Click "Add company" in the top-right corner and fill in the asset scope; the system will automatically claim matching assets.',
                        )}
                      </TableCell>
                    </TableRow>
                  )}
                  {companies.length > 0 && shownCompanies.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={4} className="py-10 text-center text-sm text-muted-foreground">
                        {t("No companies match the search.")}
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </Card>
        </TabsContent>

        {/* Root domains */}
        <TabsContent value="root_domain" className="mt-0 flex min-h-0 flex-1 flex-col">
          <AssetCard
            toolbar={searchBox}
            cols={["", "Domain", "ICP filing", "Company", ""]}
            loaded={loaded}
            total={total}
            page={page}
            size={size}
            onSize={setSize}
            onPage={setPage}
            rows={currentRows}
            selected={selected}
            onToggleAll={(ids) => dispatch({ type: "pageRowsToggled", ids })}
          >
            {slice(tabData("root_domain")).map((a) => (
              <TableRow key={a.id} className={selected.has(a.id) ? "bg-muted/40" : undefined}>
                <TableCell className="w-10 pr-0!">
                  <Checkbox
                    checked={selected.has(a.id)}
                    onCheckedChange={() => dispatch({ type: "selection/toggled", id: a.id })}
                  />
                </TableCell>
                <TableCell className="font-mono text-[13px] font-semibold">{a.domain}</TableCell>
                <TableCell className="text-[13px]">{a.icp || "—"}</TableCell>
                <TableCell className="text-[13px]">
                  {companyName(a.company_id) || <span className="text-muted-foreground">{t("Unassigned")}</span>}
                </TableCell>
                <TableCell className="w-10 pl-0! text-right">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7 text-muted-foreground hover:text-destructive"
                    onClick={() => dispatch({ type: "assetDeleteChanged", patch: { ids: [a.id], open: true } })}
                    aria-label={t("Delete asset {name}", { name: a.domain || a.id })}
                  >
                    <Trash2Icon className="size-3.5" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </AssetCard>
        </TabsContent>

        {/* IP */}
        <TabsContent value="ip" className="mt-0 flex min-h-0 flex-1 flex-col">
          <AssetCard
            toolbar={searchBox}
            cols={["", "IP", "C-segment", "Bound domains", "Open ports", ""]}
            loaded={loaded}
            total={total}
            page={page}
            size={size}
            onSize={setSize}
            onPage={setPage}
            rows={currentRows}
            selected={selected}
            onToggleAll={(ids) => dispatch({ type: "pageRowsToggled", ids })}
          >
            {slice(tabData("ip")).map((a) => (
              <TableRow key={a.id} className={selected.has(a.id) ? "bg-muted/40" : undefined}>
                <TableCell className="w-10 pr-0!">
                  <Checkbox
                    checked={selected.has(a.id)}
                    onCheckedChange={() => dispatch({ type: "selection/toggled", id: a.id })}
                  />
                </TableCell>
                <TableCell className="font-mono text-[13px] font-semibold">{a.ip}</TableCell>
                <TableCell className="font-mono text-[13px]">{a.c_segment || "—"}</TableCell>
                <TableCell>
                  <Chips items={a.bound_domains ?? []} mono />
                </TableCell>
                <TableCell>
                  <Chips
                    items={(a.open_ports ?? []).map((p) => (p.service ? `${p.port}/${p.service}` : String(p.port)))}
                    mono
                  />
                </TableCell>
                <TableCell className="w-10 pl-0! text-right">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7 text-muted-foreground hover:text-destructive"
                    onClick={() => dispatch({ type: "assetDeleteChanged", patch: { ids: [a.id], open: true } })}
                    aria-label={t("Delete asset {name}", { name: a.ip || a.id })}
                  >
                    <Trash2Icon className="size-3.5" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </AssetCard>
        </TabsContent>

        {/* Subdomains */}
        <TabsContent value="subdomain" className="mt-0 flex min-h-0 flex-1 flex-col">
          <AssetCard
            toolbar={searchBox}
            cols={["", "Domain", "Root domain", "Record type", "Record value", ""]}
            loaded={loaded}
            total={total}
            page={page}
            size={size}
            onSize={setSize}
            onPage={setPage}
            rows={currentRows}
            selected={selected}
            onToggleAll={(ids) => dispatch({ type: "pageRowsToggled", ids })}
          >
            {slice(tabData("subdomain")).map((a) => (
              <TableRow key={a.id} className={selected.has(a.id) ? "bg-muted/40" : undefined}>
                <TableCell className="w-10 pr-0!">
                  <Checkbox
                    checked={selected.has(a.id)}
                    onCheckedChange={() => dispatch({ type: "selection/toggled", id: a.id })}
                  />
                </TableCell>
                <TableCell className="font-mono text-[13px] font-semibold">{a.domain}</TableCell>
                <TableCell className="font-mono text-[13px]">{a.root_domain || "—"}</TableCell>
                <TableCell className="text-[13px]">{a.record_type || "—"}</TableCell>
                <TableCell className="max-w-xs truncate font-mono text-[13px]">
                  {(Array.isArray(a.record_value) ? a.record_value.join(", ") : a.record_value) || "—"}
                </TableCell>
                <TableCell className="w-10 pl-0! text-right">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7 text-muted-foreground hover:text-destructive"
                    onClick={() => dispatch({ type: "assetDeleteChanged", patch: { ids: [a.id], open: true } })}
                    aria-label={t("Delete asset {name}", { name: a.domain || a.id })}
                  >
                    <Trash2Icon className="size-3.5" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </AssetCard>
        </TabsContent>

        {/* Apps */}
        <TabsContent value="app" className="mt-0 flex min-h-0 flex-1 flex-col">
          <AssetCard
            toolbar={searchBox}
            cols={["", "App name", "Bundle ID", "Category", "ICP filing", ""]}
            loaded={loaded}
            total={total}
            page={page}
            size={size}
            onSize={setSize}
            onPage={setPage}
            rows={currentRows}
            selected={selected}
            onToggleAll={(ids) => dispatch({ type: "pageRowsToggled", ids })}
          >
            {slice(tabData("app")).map((a) => (
              <TableRow key={a.id} className={selected.has(a.id) ? "bg-muted/40" : undefined}>
                <TableCell className="w-10 pr-0!">
                  <Checkbox
                    checked={selected.has(a.id)}
                    onCheckedChange={() => dispatch({ type: "selection/toggled", id: a.id })}
                  />
                </TableCell>
                <TableCell className="text-[13px] font-semibold">{a.app_name || "—"}</TableCell>
                <TableCell className="font-mono text-[13px]">{a.bundle_id || "—"}</TableCell>
                <TableCell className="text-[13px]">{a.category || "—"}</TableCell>
                <TableCell className="text-[13px]">{a.app_icp || "—"}</TableCell>
                <TableCell className="w-10 pl-0! text-right">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7 text-muted-foreground hover:text-destructive"
                    onClick={() => dispatch({ type: "assetDeleteChanged", patch: { ids: [a.id], open: true } })}
                    aria-label={t("Delete asset {name}", { name: a.app_name || a.id })}
                  >
                    <Trash2Icon className="size-3.5" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </AssetCard>
        </TabsContent>

        {/* Services */}
        <TabsContent value="service" className="mt-0 flex min-h-0 flex-1 flex-col">
          <AssetCard
            toolbar={searchBox}
            cols={["", "Service", "Domain", "IP", "Port", "Status", "Title", "Fingerprint", "Auth", ""]}
            loaded={loaded}
            total={total}
            page={page}
            size={size}
            onSize={setSize}
            onPage={setPage}
            rows={currentRows}
            selected={selected}
            onToggleAll={(ids) => dispatch({ type: "pageRowsToggled", ids })}
          >
            {slice(tabData("service")).map((a) => {
              const isHttp = a.service_type === "http";
              const svc = a.service_name || (isHttp ? "http" : "") || a.service_type || "";
              let domainCell: React.ReactNode = "—";
              const href = isHttp ? httpHref(a.url) : undefined;
              if (href) {
                domainCell = (
                  <a
                    href={href}
                    target="_blank"
                    rel="noreferrer"
                    className="text-blue-600 hover:underline dark:text-blue-400"
                  >
                    {a.domain || a.url}
                  </a>
                );
              } else if (a.domain || a.url) {
                domainCell = a.domain || a.url;
              }
              return (
                <TableRow key={a.id} className={selected.has(a.id) ? "bg-muted/40" : undefined}>
                  <TableCell className="w-10 pr-0!">
                    <Checkbox
                      checked={selected.has(a.id)}
                      onCheckedChange={() => dispatch({ type: "selection/toggled", id: a.id })}
                    />
                  </TableCell>
                  <TableCell className="text-[13px]">
                    <span
                      className={cn(
                        SCOPE_PILL_CLASS,
                        "font-semibold",
                        isHttp && "bg-primary/12 text-primary dark:bg-primary/18",
                      )}
                    >
                      {svc || "—"}
                    </span>
                  </TableCell>
                  <TableCell className="max-w-[14rem] truncate font-mono text-[13px]" title={a.domain || a.url}>
                    {domainCell}
                  </TableCell>
                  <TableCell className="font-mono text-[13px]">{a.ip || "—"}</TableCell>
                  <TableCell className="font-mono text-[13px] tabular-nums">{a.port || "—"}</TableCell>
                  <TableCell>
                    {a.status_code != null ? (
                      <span
                        className={cn(
                          "font-mono text-[13px] font-semibold tabular-nums",
                          httpStatusTone(a.status_code),
                        )}
                      >
                        {a.status_code}
                      </span>
                    ) : (
                      "—"
                    )}
                  </TableCell>
                  <TableCell className="max-w-[12rem] truncate text-[13px]" title={a.page_title}>
                    {a.page_title || "—"}
                  </TableCell>
                  <TableCell>
                    <Chips items={a.technologies ?? []} />
                  </TableCell>
                  <TableCell>
                    {(a.auth ?? []).length === 0 ? (
                      <span className="text-xs text-muted-foreground">—</span>
                    ) : (
                      (a.auth ?? []).map((authItem, i) => {
                        const item = authItem as Record<string, string>;
                        const label = item.type || item.username || t("Auth");
                        return (
                          <span key={i} className="inline-flex items-center gap-1 text-[11px]">
                            <KeyRoundIcon className="size-3 text-muted-foreground" />
                            <span className="font-mono">{label}</span>
                          </span>
                        );
                      })
                    )}
                  </TableCell>
                  <TableCell className="w-10 pl-0! text-right">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7 text-muted-foreground hover:text-destructive"
                      onClick={() => dispatch({ type: "assetDeleteChanged", patch: { ids: [a.id], open: true } })}
                      aria-label={t("Delete asset {name}", { name: a.url || a.id })}
                    >
                      <Trash2Icon className="size-3.5" />
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </AssetCard>
        </TabsContent>

        {/* Endpoints */}
        <TabsContent value="endpoint" className="mt-0 flex min-h-0 flex-1 flex-col">
          <AssetCard
            toolbar={searchBox}
            cols={["", "Method", "Full URL", "Params", ""]}
            loaded={loaded}
            total={total}
            page={page}
            size={size}
            onSize={setSize}
            onPage={setPage}
            rows={currentRows}
            selected={selected}
            onToggleAll={(ids) => dispatch({ type: "pageRowsToggled", ids })}
          >
            {slice(tabData("endpoint")).map((a) => (
              <TableRow key={a.id} className={selected.has(a.id) ? "bg-muted/40" : undefined}>
                <TableCell className="w-10 pr-0!">
                  <Checkbox
                    checked={selected.has(a.id)}
                    onCheckedChange={() => dispatch({ type: "selection/toggled", id: a.id })}
                  />
                </TableCell>
                <TableCell className="w-16">
                  <MethodBadge method={a.method || ""} />
                </TableCell>
                <TableCell className="max-w-sm truncate font-mono text-[13px]" title={a.url}>
                  {a.url || "—"}
                </TableCell>
                <TableCell>
                  <Chips
                    items={(a.params ?? []).map((p) => {
                      const item = p as Record<string, string>;
                      return item.name ? `${item.name}(${item.location || "?"})` : "?";
                    })}
                    mono
                  />
                </TableCell>
                <TableCell className="w-10 pl-0! text-right">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7 text-muted-foreground hover:text-destructive"
                    onClick={() => dispatch({ type: "assetDeleteChanged", patch: { ids: [a.id], open: true } })}
                    aria-label={t("Delete asset {name}", { name: a.url || a.id })}
                  >
                    <Trash2Icon className="size-3.5" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </AssetCard>
        </TabsContent>
      </Tabs>

      <AlertDialog open={deleteOpen} onOpenChange={(open) => dispatch({ type: "assetDeleteChanged", patch: { open } })}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("Confirm delete")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("This will permanently delete {count} asset records. This action cannot be undone.", {
                count: deleteIds.length,
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{t("Cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void confirmDelete();
              }}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? t("Deleting…") : t("Confirm delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={!!companyDeleteTarget}
        onOpenChange={(o) => {
          if (!o) {
            dispatch({ type: "companyDeleteDismissed" });
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("Delete company · {name}", { name: companyDeleteTarget?.name ?? "" })}
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3">
                <p>
                  {t(
                    "This will permanently delete the company and its asset scope configuration. This action cannot be undone.",
                  )}
                </p>
                <label
                  htmlFor="delete-assets-opt"
                  className="flex cursor-pointer items-center gap-2.5 rounded-md border p-3 hover:bg-muted/50"
                >
                  <Checkbox
                    id="delete-assets-opt"
                    checked={companyDeleteAssets}
                    onCheckedChange={(v) => dispatch({ type: "companyDeleteAssetsChanged", deleteAssets: !!v })}
                  />
                  <span className="text-sm leading-snug">
                    {t("Also delete all assets under this company")}
                    <span className="block text-xs text-muted-foreground">
                      {t("Leave unchecked to keep the assets and only remove the ownership")}
                    </span>
                  </span>
                </label>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={companyDeleting}>{t("Cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void confirmDeleteCompany();
              }}
              disabled={companyDeleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {companyDeleting ? t("Deleting…") : t("Confirm delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function AssetCard({
  cols,
  loaded,
  total,
  page,
  size,
  onSize,
  onPage,
  rows: dataRows,
  selected,
  onToggleAll,
  toolbar,
  children,
}: {
  toolbar?: React.ReactNode;
  cols: string[];
  loaded: boolean;
  total: number;
  page: number;
  size: number;
  onSize: React.Dispatch<React.SetStateAction<number>>;
  onPage: React.Dispatch<React.SetStateAction<number>>;
  rows?: Asset[];
  selected?: Set<number>;
  onToggleAll?: (ids: number[]) => void;
  children: React.ReactNode;
}) {
  const childRows = React.Children.toArray(children);
  const pageCount = Math.max(1, Math.ceil(total / size));
  const start = total === 0 ? 0 : page * size + 1;
  const end = page * size + childRows.length;

  const pageIds = dataRows?.map((r) => r.id) ?? [];
  const allSelected = pageIds.length > 0 && selected != null && pageIds.every((id) => selected.has(id));
  const someSelected = selected != null && pageIds.some((id) => selected.has(id));

  return (
    // No overflow-hidden here: the DSL suggestions drop down from the toolbar over the table and must not be cut.
    <Card className="flex min-h-0 flex-col gap-0 overflow-visible py-0">
      {toolbar ? <div className="relative z-20 shrink-0 border-b px-4 py-3.5">{toolbar}</div> : null}
      <div className={cn(TABLE_SCROLL_CLASS, total === 0 && "rounded-b-xl")}>
        <Table className={CONSOLE_TABLE_CLASS}>
          <TableHeader className="sticky top-0 z-10">
            <TableRow>
              {cols.map((c, i) =>
                c === "" && i === 0 && onToggleAll ? (
                  <TableHead key={i} className="w-10 pr-0!">
                    <Checkbox
                      checked={allSelected ? true : someSelected ? "indeterminate" : false}
                      onCheckedChange={() => onToggleAll(pageIds)}
                    />
                  </TableHead>
                ) : (
                  <TableHead key={c + i}>{c && t(c)}</TableHead>
                ),
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {childRows.length > 0 ? (
              childRows
            ) : (
              <TableRow>
                <TableCell colSpan={cols.length} className="py-12 text-center text-sm text-muted-foreground">
                  {loaded ? t("No data.") : t("Loading…")}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      {total > 0 && (
        <div className="flex shrink-0 flex-wrap items-center gap-2.5 border-t px-4 py-2.5 text-[13px] text-muted-foreground">
          <Select value={String(size)} onValueChange={(v) => onSize(Number(v))}>
            <SelectTrigger size="sm" className="h-8 w-28 rounded-[9px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {PAGE_SIZES.map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {t("{count} / page", { count: n })}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <span className="tabular-nums">
            {start}–{end} / {total}
          </span>
          {pageCount > 1 && (
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="icon"
                className="size-7"
                disabled={page <= 0}
                onClick={() => onPage((p) => Math.max(0, p - 1))}
              >
                <ChevronLeftIcon />
              </Button>
              <span className="tabular-nums">
                {page + 1} / {pageCount}
              </span>
              <Button
                variant="outline"
                size="icon"
                className="size-7"
                disabled={page + 1 >= pageCount}
                onClick={() => onPage((p) => Math.min(pageCount - 1, p + 1))}
              >
                <ChevronRightIcon />
              </Button>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

// The scroll area around a table. The table's own wrapper stops scrolling so that this area scrolls both ways
// and the sticky header sticks to it.
const TABLE_SCROLL_CLASS =
  "min-h-0 flex-1 overflow-auto scrollbar-thin scrollbar-track-transparent [&>[data-slot=table-container]]:overflow-visible";

// A value pill in the asset tables: scope entries, ports, technologies, parameters.
const SCOPE_PILL_CLASS =
  "inline-flex max-w-full items-center truncate rounded-full bg-muted px-2.5 py-[3px] font-mono text-[12px] text-foreground/80";

// The quiet square icon buttons at the end of a company row.
const ROW_ICON_BUTTON_CLASS = "size-8 rounded-[9px] text-muted-foreground hover:bg-muted hover:text-foreground";

function Chips({ items, mono }: { items: string[]; mono?: boolean }) {
  const clean = items.filter(Boolean);
  if (clean.length === 0) return <span className="text-xs text-muted-foreground">—</span>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {clean.map((s, i) => (
        <span key={i} className={cn(SCOPE_PILL_CLASS, !mono && "font-sans")}>
          {s}
        </span>
      ))}
    </div>
  );
}

function CompanyAvatar({ name, logo }: { name: string; logo?: string }) {
  const initial = (name.trim()[0] ?? "?").toUpperCase();
  return (
    <Avatar className="size-7 shrink-0">
      {logo ? <AvatarImage src={logo} alt={name} /> : null}
      <AvatarFallback className="text-xs">{initial}</AvatarFallback>
    </Avatar>
  );
}

// Warnings from the backend describe pre-existing data problems (not errors in the submitted lines); the save itself
// already succeeded. Show them longer because the user must fix specific assets — a glance at the title is not enough.
function showScopeWarnings(warnings?: string[]) {
  for (const warning of warnings ?? []) {
    toast.warning(warning, { duration: 15000 });
  }
}

function savedScopeRules(company: Company): CompanyScopeRule[] {
  return (company.scope ?? [])
    .map((scope) => ({ kind: scope.kind, value: scope.raw.trim() }))
    .filter((scope) => scope.value);
}

function savedScopeText(company: Company): string {
  return savedScopeRules(company)
    .map((scope) => scope.value)
    .join("\n");
}

// Creating a company uses the same right-side drawer as tasks and LLM editing.
function CompanyDialog({ onSaved }: { onSaved: () => void }) {
  const [open, setOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [scopeText, setScopeText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const parsedScope = React.useMemo(() => parseCompanyScopeText(scopeText), [scopeText]);

  const submit = async () => {
    if (!name.trim()) {
      toast.error(t("Please enter a company name"));
      return;
    }
    if (parsedScope.errors.length > 0) {
      toast.error(t("Please fix the invalid asset scope"));
      return;
    }
    setBusy(true);
    try {
      const res = await api.createCompany(name.trim(), parsedScope.rules);
      const added = res.scope_added ?? 0;
      const invalid = res.scope_invalid ?? 0;
      if (invalid > 0)
        toast.warning(t("Company created, {added} scopes added; {invalid} invalid lines", { added, invalid }));
      else toast.success(t("Company created, {added} scopes added", { added }));
      setOpen(false);
      setName("");
      setScopeText("");
      onSaved();
    } catch (e) {
      const msg = String((e as Error)?.message ?? e);
      if (/:\s*409$/.test(msg)) toast.error(t("Company already exists; try a different name"));
      else toast.error(t("Save failed: {error}", { error: msg }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button className="h-9 rounded-[10px] px-3.5 font-bold text-[13px] shadow-[0_10px_22px_-12px_rgb(244_114_30/0.9)]">
          <PlusIcon data-icon="inline-start" /> {t("Add company")}
        </Button>
      </SheetTrigger>
      <SheetContent className="w-full! max-w-none! gap-0 p-0 sm:w-[520px]! sm:max-w-[520px]!">
        <SheetHeader className="border-b p-6">
          <SheetTitle>{t("Add company")}</SheetTitle>
          <SheetDescription>
            {t(
              "Configure the company and its asset scope. Keywords only serve as agent hints and do not automatically assign assets.",
            )}
          </SheetDescription>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto p-6">
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="cn-name">{t("Company name")}</FieldLabel>
              <Input
                id="cn-name"
                placeholder={t("e.g. Acme Corp (name must be unique)")}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <ScopeTextEditor id="cn-scope" value={scopeText} onValueChange={setScopeText} parsed={parsedScope} />
          </FieldGroup>
        </div>
        <SheetFooter className="flex-row justify-end gap-2 border-t p-4">
          <Button
            variant="outline"
            onClick={() => {
              setName("");
              setScopeText("");
              setOpen(false);
            }}
            disabled={busy}
          >
            {t("Cancel")}
          </Button>
          <Button onClick={submit} disabled={busy || !name.trim() || parsedScope.errors.length > 0}>
            {busy ? t("Saving…") : t("Save")}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

// Edit (overwrite) asset scope dialog
function EditScopeDialog({ company, onSaved }: { company: Company; onSaved: () => void }) {
  const [open, setOpen] = React.useState(false);
  const [scopeText, setScopeText] = React.useState("");
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const preservedScopeRules = React.useMemo(() => savedScopeRules(company), [company]);
  const parsedScope = React.useMemo(
    () => parseCompanyScopeText(scopeText, { preservedRules: preservedScopeRules }),
    [preservedScopeRules, scopeText],
  );

  React.useEffect(() => {
    if (!open) return;
    setScopeText(savedScopeText(company));
    setReason("");
  }, [open, company]);

  const submit = async () => {
    if (parsedScope.errors.length > 0) {
      toast.error(t("Please fix the invalid asset scope"));
      return;
    }
    setBusy(true);
    try {
      const res = await api.updateCompanyScope(company.id, parsedScope.rules, reason);
      const errCount = res.invalid ?? 0;
      if (errCount > 0) toast.warning(t("Saved; {count} invalid lines", { count: errCount }));
      else toast.success(t("Scope updated, {count} entries in total", { count: res.added }));
      showScopeWarnings(res.warnings);
      setOpen(false);
      onSaved();
    } catch (e) {
      toast.error(t("Save failed: {error}", { error: String((e as Error)?.message ?? e) }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className={ROW_ICON_BUTTON_CLASS}
          title={t("Edit asset scope · {name}", { name: company.name })}
          aria-label={t("Edit asset scope · {name}", { name: company.name })}
        >
          <PencilIcon className="size-4" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("Edit asset scope · {name}", { name: company.name })}</DialogTitle>
          <DialogDescription>
            {t(
              "Saving replaces all existing scopes. ICP matches assets exactly; company keywords only serve as agent hints.",
            )}
          </DialogDescription>
        </DialogHeader>
        <FieldGroup className="py-2">
          <ScopeTextEditor
            id={`edit-company-scope-${company.id}`}
            value={scopeText}
            onValueChange={setScopeText}
            parsed={parsedScope}
          />
          <Field>
            <FieldLabel htmlFor="es-reason">{t("Attribution basis (optional)")}</FieldLabel>
            <Input
              id="es-reason"
              placeholder={t("e.g. certificate / whois / ASN evidence")}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
        </FieldGroup>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>
            {t("Cancel")}
          </Button>
          <Button onClick={submit} disabled={busy || parsedScope.errors.length > 0}>
            {busy ? t("Saving…") : t("Overwrite save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Append asset scope dialog
function AppendScopeDialog({ company, onSaved }: { company: Company; onSaved: () => void }) {
  const [open, setOpen] = React.useState(false);
  const [scopeText, setScopeText] = React.useState("");
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const parsedScope = React.useMemo(() => parseCompanyScopeText(scopeText), [scopeText]);

  React.useEffect(() => {
    if (!open) return;
    setScopeText("");
    setReason("");
  }, [open]);

  const submit = async () => {
    if (parsedScope.rules.length === 0) {
      toast.error(t("Please enter the scopes to append"));
      return;
    }
    if (parsedScope.errors.length > 0) {
      toast.error(t("Please fix the invalid asset scope"));
      return;
    }
    setBusy(true);
    try {
      const res = await api.addCompanyScope(company.id, parsedScope.rules, reason);
      const errCount = res.invalid ?? 0;
      if (errCount > 0) toast.warning(t("Saved; {count} invalid lines", { count: errCount }));
      else toast.success(t("Appended {count} scopes", { count: res.added }));
      showScopeWarnings(res.warnings);
      setOpen(false);
      onSaved();
    } catch (e) {
      toast.error(t("Save failed: {error}", { error: String((e as Error)?.message ?? e) }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className={ROW_ICON_BUTTON_CLASS}
          title={t("Append asset scope · {name}", { name: company.name })}
          aria-label={t("Append asset scope · {name}", { name: company.name })}
        >
          <PlusIcon className="size-4" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("Append asset scope · {name}", { name: company.name })}</DialogTitle>
          <DialogDescription>
            {t(
              "New scopes are appended to the existing ones. ICP matches assets exactly; company keywords only serve as agent hints.",
            )}
          </DialogDescription>
        </DialogHeader>
        <FieldGroup className="py-2">
          <ScopeTextEditor
            id={`append-company-scope-${company.id}`}
            value={scopeText}
            onValueChange={setScopeText}
            parsed={parsedScope}
          />
          <Field>
            <FieldLabel htmlFor="as-reason">{t("Attribution basis (optional)")}</FieldLabel>
            <Input
              id="as-reason"
              placeholder={t("e.g. certificate / whois / ASN evidence")}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
        </FieldGroup>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>
            {t("Cancel")}
          </Button>
          <Button onClick={submit} disabled={busy || parsedScope.rules.length === 0 || parsedScope.errors.length > 0}>
            {busy ? t("Saving…") : t("Append")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
