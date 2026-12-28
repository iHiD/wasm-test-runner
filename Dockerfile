FROM node:26.13.1-bookworm-slim@sha256:0042e17d232a87a2cd485be1da7900fca4d10a4ad11b29e9285da1d2e54798c9 AS wasm-tools

# wasm-tools builds programs with a table of the line of each instruction
ARG TARGETARCH
ARG WASM_TOOLS_VERSION=1.264.0
RUN set -ex && \
    case "${TARGETARCH}" in \
      arm64) arch=aarch64; sum=1646cc35fb7c740c466595608588ee82e98b09f46b3976c6c79340c942df5bda ;; \
      amd64) arch=x86_64; sum=cd8f0476b2cf39b5ea938b1617cfd26b288323049ba623db111b49da718fd4a1 ;; \
      *) echo "no wasm-tools for ${TARGETARCH}" >&2; exit 1 ;; \
    esac && \
    name="wasm-tools-${WASM_TOOLS_VERSION}-${arch}-linux" && \
    node -e 'fetch(process.argv[1]).then(async (r) => { if (!r.ok) throw new Error(r.status); process.stdout.write(Buffer.from(await r.arrayBuffer())) })' \
      "https://github.com/bytecodealliance/wasm-tools/releases/download/v${WASM_TOOLS_VERSION}/${name}.tar.gz" > /tmp/wasm-tools.tar.gz && \
    echo "${sum}  /tmp/wasm-tools.tar.gz" | sha256sum -c - && \
    tar -xzf /tmp/wasm-tools.tar.gz -C /tmp && \
    mv "/tmp/${name}/wasm-tools" /usr/local/bin/wasm-tools

FROM node:26.13.1-bookworm-slim@sha256:0042e17d232a87a2cd485be1da7900fca4d10a4ad11b29e9285da1d2e54798c9

# fetch latest security updates
# jq is needed to read JSON configuration files
RUN set -ex && \
    apt-get update && \
    apt-get upgrade -y && \
    apt-get install jq -y && \
    rm -rf /var/lib/apt/lists/*

# add a non-root user to run our code as
RUN adduser --disabled-password --gecos "" appuser

# install our test runner to /opt
WORKDIR /opt/test-runner

# Install pnpm
RUN npm install -g pnpm

# install all the development modules (used for building)
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --ignore-scripts

# Build the test runner
COPY src/ src/
COPY babel.config.cjs tsconfig.json ./
RUN pnpm build

# install only the node_modules we need for production
RUN rm -rf node_modules && \
    pnpm install --prod --ignore-scripts && \
    pnpm store prune

COPY . .
COPY --from=wasm-tools /usr/local/bin/wasm-tools /usr/local/bin/wasm-tools

USER appuser
ENTRYPOINT [ "/opt/test-runner/bin/run.sh" ]
