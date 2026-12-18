import React from "react";
import "./pagination.css";

function getPageNumbers(currentPage, pageCount) {
  if (pageCount <= 7) {
    return Array.from({ length: pageCount }, (_, index) => index + 1);
  }

  const pages = [1];
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(pageCount - 1, currentPage + 1);

  if (start > 2) pages.push("ellipsis-start");
  for (let page = start; page <= end; page += 1) {
    pages.push(page);
  }
  if (end < pageCount - 1) pages.push("ellipsis-end");
  pages.push(pageCount);

  return pages;
}

export default function Pagination({
  currentPage,
  totalItems,
  pageSize,
  onPageChange,
  ariaLabel,
}) {
  if (!totalItems) return null;

  const pageCount = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), pageCount);
  const startItem = (safePage - 1) * pageSize + 1;
  const endItem = Math.min(safePage * pageSize, totalItems);
  const pages = getPageNumbers(safePage, pageCount);

  return (
    <nav className="table-pagination" aria-label={ariaLabel}>
      <span className="table-pagination-info">
        Showing {startItem}-{endItem} of {totalItems}
      </span>
      <div className="table-pagination-controls">
        <button
          type="button"
          onClick={() => onPageChange(safePage - 1)}
          disabled={safePage === 1}
        >
          Previous
        </button>
        {pages.map((entry) =>
          typeof entry === "string" ? (
            <span className="table-pagination-ellipsis" key={entry} aria-hidden="true">
              ...
            </span>
          ) : (
            <button
              key={entry}
              type="button"
              className={entry === safePage ? "is-active" : undefined}
              aria-current={entry === safePage ? "page" : undefined}
              onClick={() => onPageChange(entry)}
            >
              {entry}
            </button>
          ),
        )}
        <button
          type="button"
          onClick={() => onPageChange(safePage + 1)}
          disabled={safePage === pageCount}
        >
          Next
        </button>
      </div>
    </nav>
  );
}
