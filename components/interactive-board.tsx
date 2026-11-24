"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ApplicationStatus } from "@prisma/client";
import {
  ExternalLink,
  GripVertical,
  MessageSquarePlus,
  Pencil,
  X,
} from "lucide-react";
import { addApplicationNote } from "@/app/actions/application-notes";
import { updateApplicationStatus } from "@/app/actions/applications";
import { ArchiveApplicationButton } from "@/components/archive-application-button";
import { CompanyAvatar } from "@/components/company-avatar";
import { DeleteApplicationButton } from "@/components/delete-application-button";
import { RadarCard, type RadarCardItem } from "@/components/radar-card";
import { RestoreApplicationButton } from "@/components/restore-application-button";
import { useToast } from "@/components/toast-provider";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  APPLICATION_STATUSES,
  boardMoveLabel,
  boardMoveTargets,
  statusBadgeClass,
  statusLabel,
  statusVariant,
} from "@/lib/application-status";
import { VisitLink } from "@/components/visit-link";
import { cn } from "@/lib/utils";

export type BoardNoteItem = {
  id: string;
  body: string;
  createdAt: string;
};

export type BoardCardData = {
  id: string;
  company: string;
  role: string;
  url: string | null;
  status: ApplicationStatus;
  dateLabel: string;
  archived: boolean;
  radar: RadarCardItem | null;
  notes: BoardNoteItem[];
};

export function InteractiveBoard({
  initialItems,
  archived,
}: {
  initialItems: BoardCardData[];
  archived: boolean;
}) {
  const router = useRouter();
  const toast = useToast();

  const [items, setItems] = useState<BoardCardData[]>(initialItems);
  const [prevInitial, setPrevInitial] = useState(initialItems);
  if (prevInitial !== initialItems) {
    setPrevInitial(initialItems);
    setItems(initialItems);
  }

  const defaultTab =
    APPLICATION_STATUSES.find((status) =>
      items.some((item) => item.status === status)
    ) ?? "APPLIED";
  const [mobileStatus, setMobileStatus] =
    useState<ApplicationStatus>(defaultTab);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverStatus, setDragOverStatus] =
    useState<ApplicationStatus | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [noteBody, setNoteBody] = useState("");
  const [notePending, startNoteTransition] = useTransition();

  const selectedCard = selectedId
    ? (items.find((item) => item.id === selectedId) ?? null)
    : null;

  useEffect(() => {
    if (!selectedId) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setSelectedId(null);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [selectedId]);

  async function handleMove(card: BoardCardData, target: ApplicationStatus) {
    if (card.status === target) return;
    const previous = items;
    setItems((prev) =>
      prev.map((item) =>
        item.id === card.id ? { ...item, status: target } : item
      )
    );

    if (target === "OFFER") {
      toast.celebrate(`Offer from ${card.company}! Congrats!`);
    } else {
      toast.success(`Moved ${card.company} to ${statusLabel(target)}`);
    }

    try {
      await updateApplicationStatus(card.id, target);
      router.refresh();
    } catch {
      setItems(previous);
      toast.error(`Could not move ${card.company}.`);
    }
  }

  function handleQuickNote(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedCard || !noteBody.trim()) return;
    const formData = new FormData();
    formData.set("body", noteBody.trim());
    const cardId = selectedCard.id;
    const text = noteBody.trim();

    startNoteTransition(async () => {
      const res = await addApplicationNote(cardId, {}, formData);
      if (res.error) {
        toast.error(res.error);
        return;
      }
      setNoteBody("");
      setItems((prev) =>
        prev.map((item) =>
          item.id === cardId
            ? {
                ...item,
                notes: [
                  {
                    id: `optimistic-${Date.now()}`,
                    body: text,
                    createdAt: new Date().toISOString(),
                  },
                  ...item.notes,
                ],
              }
            : item
        )
      );
      toast.success("Note added");
      router.refresh();
    });
  }

  const grouped = Object.fromEntries(
    APPLICATION_STATUSES.map((status) => [
      status,
      items.filter((item) => item.status === status),
    ])
  ) as Record<ApplicationStatus, BoardCardData[]>;

  function renderColumn(status: ApplicationStatus, isDesktop: boolean) {
    const cards = grouped[status];
    const isDropTarget = isDesktop && !archived && dragOverStatus === status;

    return (
      <section
        key={status}
        onDragOver={
          isDesktop && !archived
            ? (event) => {
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                if (dragOverStatus !== status) setDragOverStatus(status);
              }
            : undefined
        }
        onDragLeave={
          isDesktop && !archived
            ? (event) => {
                if (
                  !event.currentTarget.contains(
                    event.relatedTarget as Node | null
                  )
                ) {
                  setDragOverStatus((prev) => (prev === status ? null : prev));
                }
              }
            : undefined
        }
        onDrop={
          isDesktop && !archived
            ? (event) => {
                event.preventDefault();
                const cardId =
                  event.dataTransfer.getData("text/plain") || draggingId;
                setDraggingId(null);
                setDragOverStatus(null);
                if (!cardId) return;
                const card = items.find((item) => item.id === cardId);
                if (card) {
                  void handleMove(card, status);
                }
              }
            : undefined
        }
        className={cn(
          "flex min-h-[16rem] flex-col rounded-xl border bg-muted/30 transition-all duration-150 xl:min-h-[26rem]",
          isDropTarget && "border-primary/50 bg-primary/[0.04] ring-2 ring-primary/30"
        )}
      >
        <header className="flex items-center justify-between gap-2 border-b px-3 py-2">
          <h2 className="text-sm font-medium">
            {statusLabel(status)} ({cards.length})
          </h2>
          <Badge
            variant={statusVariant(status)}
            className={statusBadgeClass(status)}
          >
            {statusLabel(status)}
          </Badge>
        </header>

        <div className="flex flex-1 flex-col gap-2.5 p-3">
          {cards.length === 0 ? (
            <div
              className={cn(
                "flex flex-1 items-center justify-center rounded-lg border border-dashed px-3 py-8 text-center text-xs text-muted-foreground transition-colors",
                isDropTarget && "border-primary/60 text-foreground"
              )}
            >
              {isDropTarget
                ? `Drop to move to ${statusLabel(status)}`
                : `No ${statusLabel(status).toLowerCase()} applications`}
            </div>
          ) : (
            cards.map((card) => {
              const isDragging = draggingId === card.id;
              return (
                <article
                  key={card.id}
                  draggable={isDesktop && !archived}
                  onDragStart={
                    isDesktop && !archived
                      ? (event) => {
                          event.dataTransfer.setData("text/plain", card.id);
                          event.dataTransfer.effectAllowed = "move";
                          setDraggingId(card.id);
                        }
                      : undefined
                  }
                  onDragEnd={
                    isDesktop && !archived
                      ? () => {
                          setDraggingId(null);
                          setDragOverStatus(null);
                        }
                      : undefined
                  }
                  className={cn(
                    "group animate-card-enter rounded-lg border bg-card p-3 shadow-xs transition-all duration-150 hover:border-foreground/20 hover:shadow-sm",
                    isDesktop && !archived && "cursor-grab active:cursor-grabbing",
                    isDragging && "scale-[0.98] opacity-50 ring-2 ring-primary/30"
                  )}
                >
                  <div className="flex items-start gap-2.5">
                    <CompanyAvatar company={card.company} size="sm" className="mt-0.5" />
                    <button
                      type="button"
                      onClick={() => setSelectedId(card.id)}
                      className="min-w-0 flex-1 text-left focus-visible:outline-none"
                    >
                      <p
                        className="truncate font-semibold leading-snug group-hover:underline"
                        title={card.company}
                      >
                        {card.company}
                      </p>
                      <p
                        className="truncate text-xs text-muted-foreground"
                        title={card.role}
                      >
                        {card.role}
                      </p>
                    </button>
                    {isDesktop && !archived ? (
                      <GripVertical
                        aria-hidden="true"
                        className="mt-0.5 size-4 shrink-0 text-muted-foreground/40 transition-colors group-hover:text-muted-foreground"
                      />
                    ) : null}
                  </div>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[11px] text-muted-foreground">
                    <span>{card.dateLabel}</span>
                    {card.notes.length > 0 ? (
                      <span>
                        {card.notes.length}{" "}
                        {card.notes.length === 1 ? "note" : "notes"}
                      </span>
                    ) : null}
                  </div>

                  {card.radar &&
                  (card.radar.urgency === "overdue" ||
                    card.radar.urgency === "due_soon") ? (
                    <div className="mt-2">
                      <Badge
                        variant="outline"
                        className={
                          card.radar.isGhosted
                            ? "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
                            : card.radar.urgency === "overdue"
                              ? "border-amber-500/35 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                              : "border-sky-500/35 bg-sky-500/15 text-sky-800 dark:text-sky-300"
                        }
                      >
                        {card.radar.isGhosted
                          ? `Ghosted? · ${card.radar.daysSinceTouch}d`
                          : card.radar.urgency === "overdue"
                            ? "Follow up due"
                            : "Follow up soon"}
                      </Badge>
                    </div>
                  ) : card.radar?.nextFollowUpLabel ? (
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Check-in {card.radar.nextFollowUpLabel}
                    </p>
                  ) : null}

                  {archived ? (
                    <Badge variant="outline" className="mt-2">
                      Archived
                    </Badge>
                  ) : null}

                  <div className="mt-3 flex flex-wrap items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => setSelectedId(card.id)}
                    >
                      Open
                    </Button>
                    <VisitLink url={card.url} size="xs" />
                    {archived ? (
                      <RestoreApplicationButton id={card.id} size="xs" />
                    ) : (
                      <ArchiveApplicationButton
                        id={card.id}
                        company={card.company}
                        size="xs"
                      />
                    )}
                    <DeleteApplicationButton
                      id={card.id}
                      company={card.company}
                      size="xs"
                    />
                  </div>

                  {!archived ? (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {boardMoveTargets(card.status).map((target) => (
                        <Button
                          key={target}
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => void handleMove(card, target)}
                        >
                          {boardMoveLabel(card.status, target)}
                        </Button>
                      ))}
                    </div>
                  ) : null}
                </article>
              );
            })
          )}
        </div>
      </section>
    );
  }

  return (
    <>
      {/* Mobile & tablet: stage pill tabs + single full-width column */}
      <div className="flex flex-col gap-3 xl:hidden">
        <div
          role="tablist"
          aria-label="Application stages"
          className="flex flex-wrap gap-1.5"
        >
          {APPLICATION_STATUSES.map((status) => {
            const selected = status === mobileStatus;
            return (
              <button
                key={status}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setMobileStatus(status)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                  selected
                    ? "border-primary bg-primary text-primary-foreground"
                    : "bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                <span>{statusLabel(status)}</span>
                <span
                  className={cn(
                    "inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px]",
                    selected
                      ? "bg-primary-foreground/20 text-primary-foreground"
                      : "bg-muted text-foreground"
                  )}
                >
                  {grouped[status].length}
                </span>
              </button>
            );
          })}
        </div>

        {renderColumn(mobileStatus, false)}
      </div>

      {/* Desktop: 5-column drag-and-drop Kanban board */}
      <div className="hidden xl:grid xl:grid-cols-5 xl:gap-4">
        {APPLICATION_STATUSES.map((status) => (
          <div key={status} className="min-w-0">
            {renderColumn(status, true)}
          </div>
        ))}
      </div>

      {/* Slide-over application detail drawer */}
      {selectedCard ? (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={(event) => {
            if (event.target === event.currentTarget) setSelectedId(null);
          }}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={`${selectedCard.company} details`}
            className="flex h-full w-full max-w-md flex-col border-l bg-background shadow-2xl animate-in slide-in-from-right duration-200"
          >
            <header className="flex items-start justify-between gap-3 border-b p-4 sm:p-5">
              <div className="flex min-w-0 items-start gap-3">
                <CompanyAvatar company={selectedCard.company} size="lg" />
                <div className="min-w-0">
                  <h2 className="truncate text-lg font-semibold tracking-tight">
                    {selectedCard.company}
                  </h2>
                  <p className="truncate text-sm text-muted-foreground">
                    {selectedCard.role}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <Badge
                      variant={statusVariant(selectedCard.status)}
                      className={statusBadgeClass(selectedCard.status)}
                    >
                      {statusLabel(selectedCard.status)}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {selectedCard.dateLabel}
                    </span>
                  </div>
                </div>
              </div>

              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => setSelectedId(null)}
                aria-label="Close drawer"
              >
                <X className="size-4" />
              </Button>
            </header>

            <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-4 sm:p-5">
              {/* Quick links */}
              <div className="flex flex-wrap items-center gap-2">
                {selectedCard.url ? (
                  <a
                    href={selectedCard.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={buttonVariants({ variant: "outline", size: "sm" })}
                  >
                    <ExternalLink className="size-3.5" />
                    Visit posting
                  </a>
                ) : null}
                <Link
                  href={`/applications/${selectedCard.id}`}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  <Pencil className="size-3.5" />
                  Full edit page
                </Link>
              </div>

              {/* Stage mover */}
              {!archived ? (
                <div className="flex flex-col gap-2">
                  <p className="text-xs font-medium text-muted-foreground">
                    Move stage
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {APPLICATION_STATUSES.map((target) => {
                      const active = selectedCard.status === target;
                      return (
                        <button
                          key={target}
                          type="button"
                          onClick={() => void handleMove(selectedCard, target)}
                          className={cn(
                            "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                            active
                              ? "border-primary bg-primary text-primary-foreground"
                              : "bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                          )}
                        >
                          {statusLabel(target)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {/* Follow-up & email draft */}
              {selectedCard.radar ? (
                <div className="flex flex-col gap-2">
                  <p className="text-xs font-medium text-muted-foreground">
                    Follow-up &amp; email draft
                  </p>
                  <RadarCard item={selectedCard.radar} compact />
                </div>
              ) : null}

              {/* Quick notes timeline */}
              <div className="flex flex-col gap-2.5">
                <p className="text-xs font-medium text-muted-foreground">
                  Notes ({selectedCard.notes.length})
                </p>
                <form
                  onSubmit={handleQuickNote}
                  className="flex flex-col gap-2"
                >
                  <Textarea
                    rows={3}
                    value={noteBody}
                    onChange={(event) => setNoteBody(event.target.value)}
                    placeholder="Add interview feedback, recruiter name, follow-up…"
                  />
                  <div className="flex justify-end">
                    <Button
                      type="submit"
                      size="sm"
                      disabled={notePending || !noteBody.trim()}
                    >
                      <MessageSquarePlus className="size-3.5" />
                      {notePending ? "Adding…" : "Add note"}
                    </Button>
                  </div>
                </form>

                {selectedCard.notes.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No notes yet.</p>
                ) : (
                  <ol className="flex flex-col gap-2">
                    {selectedCard.notes.map((note) => (
                      <li
                        key={note.id}
                        className="rounded-lg border bg-muted/30 p-2.5 text-xs"
                      >
                        <time className="text-[11px] text-muted-foreground">
                          {new Date(note.createdAt).toLocaleString()}
                        </time>
                        <p className="mt-1 whitespace-pre-wrap text-sm">
                          {note.body}
                        </p>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </div>

            <footer className="flex items-center justify-between gap-2 border-t bg-muted/20 px-4 py-3 sm:px-5">
              <div className="flex items-center gap-2">
                {archived ? (
                  <RestoreApplicationButton id={selectedCard.id} size="sm" />
                ) : (
                  <ArchiveApplicationButton
                    id={selectedCard.id}
                    company={selectedCard.company}
                    size="sm"
                  />
                )}
                <DeleteApplicationButton
                  id={selectedCard.id}
                  company={selectedCard.company}
                  size="sm"
                />
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setSelectedId(null)}
              >
                Close
              </Button>
            </footer>
          </aside>
        </div>
      ) : null}
    </>
  );
}
