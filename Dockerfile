FROM debian:13.8@sha256:3cda3ca472ce45507a5109c6a3907093e24d9ae67d55954c9a07a45665dafba2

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
