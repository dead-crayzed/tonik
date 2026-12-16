#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ -f tonik-image.tar ]; then
  docker load -i tonik-image.tar
elif [ -f Dockerfile ]; then
  docker build -t tonik-mvp:2.0 .
else
  cd ..
  docker build -t tonik-mvp:2.0 .
fi
exec docker run --rm --init -p 127.0.0.1:3030:3030 tonik-mvp:2.0
