FROM debian:13.8@sha256:db311a288aef4e4e0a3c2c1de9a948150774c7a16ac449fc117c899faff8902c

RUN DEBIAN_FRONTEND="noninteractive" apt-get -y update
RUN DEBIAN_FRONTEND="noninteractive" apt-get -y install curl python3 python3-pip firefox-esr libwebp-dev

WORKDIR /app
COPY requirements.txt .

RUN DEBIAN_FRONTEND="noninteractive" pip install --no-cache-dir --only-binary :all: -r /app/requirements.txt --break-system-packages

COPY scripts/install_geckodriver.sh .
COPY scripts/entrypoint.sh .
COPY scripts/make_gif.py .

RUN bash ./install_geckodriver.sh
RUN chmod +x entrypoint.sh

ENTRYPOINT ["/app/entrypoint.sh"]
