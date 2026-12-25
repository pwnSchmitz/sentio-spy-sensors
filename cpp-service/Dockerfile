# Build stage: Trantor + libpqxx + Drogon from source, then the service.
FROM debian:trixie-slim AS build

ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
        build-essential \
        cmake \
        git \
        pkg-config \
        libssl-dev \
        uuid-dev \
        zlib1g-dev \
        libpq-dev \
        python3 \
        ca-certificates \
    && rm -rf /var/lib/apt/lists/*

ENV PKG_CONFIG_PATH=/usr/local/lib/pkgconfig

# jsoncpp (the version Drogon consumes; built from source for reproducibility)
RUN git clone --depth 1 --branch 1.9.6 https://github.com/open-source-parsers/jsoncpp.git /src/jsoncpp \
    && cmake -S /src/jsoncpp -B /src/jsoncpp/build \
        -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DCMAKE_INSTALL_PREFIX=/usr/local \
        -DJSONCPP_WITH_TESTS=OFF -DJSONCPP_WITH_POST_BUILD_UNITTEST=OFF \
    && cmake --build /src/jsoncpp/build -j2 \
    && cmake --install /src/jsoncpp/build

# Trantor (network layer used by Drogon)
RUN git clone --depth 1 --branch v1.5.19 https://github.com/an-tao/trantor.git /src/trantor \
    && cmake -S /src/trantor -B /src/trantor/build \
        -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DCMAKE_INSTALL_PREFIX=/usr/local \
    && cmake --build /src/trantor/build -j2 \
    && cmake --install /src/trantor/build

# libpqxx (autotools build: the CMake build is incompatible with CMake 3.31;
# python3 is required by libpqxx's configitems generator)
RUN git clone --depth 1 --branch 7.8.1 https://github.com/jtv/libpqxx.git /src/libpqxx \
    && cd /src/libpqxx \
    && ./configure --prefix=/usr/local --disable-shared \
    && make -j2 \
    && make install

# Drogon (HTTP + WebSocket framework)
RUN git clone --depth 1 --branch v1.9.5 https://github.com/drogonframework/drogon.git /src/drogon \
    && cmake -S /src/drogon -B /src/drogon/build \
        -DCMAKE_BUILD_TYPE=Release \
        -DBUILD_SHARED_LIBS=OFF \
        -DUSE_SUBMODULE=OFF \
        -DBUILD_ORM=OFF \
        -DBUILD_EXAMPLES=OFF \
        -DBUILD_CTL=OFF \
        -DBUILD_BROTLI=OFF \
        -DBUILD_YAML_CONFIG=OFF \
        -DBUILD_DOC=OFF \
    && cmake --build /src/drogon/build -j2 \
    && cmake --install /src/drogon/build

WORKDIR /app
COPY CMakeLists.txt ./
COPY src ./src
RUN cmake -S . -B build -DCMAKE_BUILD_TYPE=Release \
    && cmake --build build -j2

# Runtime stage
FROM debian:trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
        ca-certificates libssl3t64 libpq5 zlib1g libuuid1 libzstd1 \
    && rm -rf /var/lib/apt/lists/*
COPY --from=build /app/build/cpp_service /usr/local/bin/cpp_service
EXPOSE 8081
CMD ["cpp_service"]
