# syntax=docker/dockerfile:1

# Monorepo Dockerfile — builds ONE workspace app per image. Pass APP=tools or
# APP=studio; each app ships with only the system toolchain its routes need.
#   docker build --build-arg APP=tools -t wiserfiles-tools .
#   docker build --build-arg APP=studio -t wiserfiles-studio .
ARG APP=tools

FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/tools/package.json apps/tools/package.json
COPY apps/studio/package.json apps/studio/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY packages/ui/package.json packages/ui/package.json
RUN npm install

FROM node:22-bookworm-slim AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# NEXT_PUBLIC_* vars are inlined into the client bundle at build time, so the
# Clerk publishable key MUST be present here (not just at runtime). It is a
# public key, so baking it into the image is safe; the secret key stays
# runtime-only. The cross-app URL defaults keep the original single-domain
# links working until the second app moves to its own domain.
ARG NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_STUDIO_URL
ARG NEXT_PUBLIC_TOOLS_URL
ENV NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=$NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
ENV NEXT_PUBLIC_STUDIO_URL=$NEXT_PUBLIC_STUDIO_URL
ENV NEXT_PUBLIC_TOOLS_URL=$NEXT_PUBLIC_TOOLS_URL
ARG APP
RUN npm run build --workspace @wiserfiles/$APP

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ARG APP
ENV APP=$APP

# Run as a non-root user. No passwordless sudo is granted: user-submitted
# code runs in the studio container, and sudo + a package manager is a
# documented privilege-escalation path. TeX collections are pre-installed
# above, and missing .sty packages install into the app user's own texmf tree
# via tlmgr (no root required).
#
# Per-app toolchains:
#   tools  — OCR/office conversion binaries (ocrmypdf, tesseract, ghostscript,
#            qpdf, libreoffice-writer) + the pdf2docx/pymupdf/openpyxl/
#            python-pptx pip set for the pdf-to-* converters.
#   studio — TeX Live full-ish set + pandoc + g++ (run-code) + python3 with
#            matplotlib (run-figure) and openpyxl (marks-sheet exports).
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      python3 python3-pip \
 && case "$APP" in \
      tools) apt-get install -y --no-install-recommends \
        ocrmypdf=14.0.1+dfsg1-1 tesseract-ocr=5.3.0-2 ghostscript qpdf libreoffice-writer=4:7.4.7-1+deb12u14 \
        tesseract-ocr-deu tesseract-ocr-eng tesseract-ocr-fra tesseract-ocr-spa tesseract-ocr-ita tesseract-ocr-por tesseract-ocr-nld tesseract-ocr-pol \
      && pip3 install --no-cache-dir --break-system-packages pdf2docx==0.5.13 pymupdf==1.28.2 python-docx==1.2.0 openpyxl==3.1.5 python-pptx==1.0.2 pytest==8.3.4 ;; \
      studio) apt-get install -y --no-install-recommends \
        latexmk texlive-extra-utils texlive-latex-base texlive-latex-recommended texlive-latex-extra texlive-fonts-recommended texlive-fonts-extra texlive-science texlive-publishers texlive-pictures texlive-bibtex-extra biber pandoc python3-matplotlib g++ \
      && pip3 install --no-cache-dir --break-system-packages openpyxl==3.1.5 ;; \
      *) echo "ERROR: APP must be 'tools' or 'studio'" >&2; exit 1 ;; \
    esac \
 && rm -rf /var/lib/apt/lists/* \
 && useradd --create-home --shell /bin/bash app

COPY package.json package-lock.json ./
COPY apps/tools/package.json apps/tools/package.json
COPY apps/studio/package.json apps/studio/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY packages/ui/package.json packages/ui/package.json
RUN npm install --omit=dev

COPY --from=builder /app/apps/${APP}/.next ./apps/${APP}/.next
COPY --from=builder /app/apps/${APP}/public ./apps/${APP}/public
COPY --from=builder /app/apps/${APP}/next.config.ts ./apps/${APP}/next.config.ts
# Server-side helper scripts (both images get both sets; each is a few KB).
COPY scripts/pdf2word-convert.py ./scripts/pdf2word-convert.py
COPY scripts/pdf2word-structured.py ./scripts/pdf2word-structured.py
COPY scripts/pdf2excel.py ./scripts/pdf2excel.py
COPY scripts/pdf2powerpoint.py ./scripts/pdf2powerpoint.py
COPY scripts/redact-pdf.py ./scripts/redact-pdf.py
COPY scripts/assess-export.py ./scripts/assess-export.py
COPY scripts/roster-export.py ./scripts/roster-export.py
COPY scripts/sandbox-runner.mjs ./scripts/sandbox-runner.mjs
COPY vendor/doctest/doctest.h /doctest/doctest.h
COPY scripts/log-binary-versions.sh ./scripts/log-binary-versions.sh

# Give the runtime user ownership of the app directory (Next.js writes .next/cache),
# then drop privileges. Missing .sty packages install into ~app/texmf via tlmgr
# (user tree, no root).
RUN chown -R app:app /app

USER app

EXPOSE 3000
CMD ["sh", "-c", "sh /app/scripts/log-binary-versions.sh && npm run start --workspace @wiserfiles/${APP}"]
