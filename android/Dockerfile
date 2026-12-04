# Nur zum Bauen der Android-App (Java 17 und zip). Das Android-SDK wird von außen eingehängt.
FROM ubuntu:24.04
RUN apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq openjdk-17-jdk-headless unzip zip >/dev/null
