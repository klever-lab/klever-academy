# Publishing

Edit the [learning data](learning-data.md) in the checkout or through GitHub. Commit the content update and follow the repository's [validation and batching rules](../AGENTS.md#rules) when publishing through `main`.

## Continuous integration

The **CI** workflow runs on pushes, pull requests, and manual dispatches. It installs the locked dependencies, validates the catalog, builds the frontend, runs the Node server tests, installs Chromium, and runs the Playwright suite against the real Node + SQLite server. [CI workflow](../.github/workflows/ci.yml)

On `main` and manual dispatches, a second job builds the image and pushes it to `ghcr.io/klever-lab/klever-academy` as `:main` and `:sha-<commit>`. Before pushing, it starts the image as UID `10001` with a read-only root filesystem, all capabilities dropped, `no-new-privileges`, and only `/tmp` and `/var/lib/klever-academy` writable. The smoke test requests `/healthz` and `/api/library`; any failure stops publication.

Set the GHCR package visibility to public once after the first push. The Guaranine manifests and updater pull it anonymously.

## Guaranine

The [Kubernetes manifests](../kubernetes/) target the Guaranine K3s cluster on Kairos/Hadron:

- `namespace.yaml` creates `klever-academy` with Pod Security `restricted` for enforce, audit, and warn.
- `storage-and-network.yaml` creates the `1Gi` `openebs-hostpath` `ReadWriteOnce` volume, default-deny networking, and the app's DNS, Cloudflare Tunnel, and in-cluster Argument Arena stats egress rules: `kube-dns` on UDP/TCP `53`, public TCP/UDP `7844` plus TCP `443` for `cloudflared`, and TCP `8080` to `app: argument-arena` pods in namespace `argument-arena`.
- `deployment.yaml` runs one app replica with `strategy: Recreate`, a read-only root filesystem, dropped capabilities, and no service-account token. It sets `ARGUMENT_ARENA_URL` to the in-cluster `argument-arena-stats` Service for read-only `/api/arena/*` proxying. Its `cloudflare/cloudflared` sidecar reads the tunnel token from the `tunnel-token` key in the `klever-academy-cloudflare` Secret and proxies public HTTPS to `http://127.0.0.1:8080` through the tunnel.
- `updater.yaml` installs a namespace-scoped updater `CronJob`. Every five minutes it reads the `:main` digest from GHCR and patches `deployment/klever-academy` to that digest when it changes. Its Role can only `get` and `patch` that deployment.

The public address is `https://academy.klever.lol/`, served by a Cloudflare Tunnel whose Public Hostname `academy.klever.lol` routes to `http://127.0.0.1:8080`.

### One-time operator bootstrap

Headless workers and CI cannot apply manifests: they have no cluster kubeconfig or Cloudflare Tunnel token. Run this once from the operator machine with access to the Cloudflare dashboard and the Guaranine cluster.

Create a Cloudflare Tunnel for the `klever.lol` zone, add the Public Hostname `academy.klever.lol` routed to `http://127.0.0.1:8080`, and copy the tunnel token. Then create the Secret and apply the manifests:

```sh
read -rsp 'Cloudflare tunnel token: ' CF_TUNNEL_TOKEN; echo
kubectl apply -f kubernetes/namespace.yaml
kubectl -n klever-academy create secret generic klever-academy-cloudflare \
  --from-literal=tunnel-token="$CF_TUNNEL_TOKEN"
unset CF_TUNNEL_TOKEN
kubectl apply -f kubernetes/
kubectl -n klever-academy rollout status deployment/klever-academy
```

`kubectl apply -f kubernetes/` also reapplies the namespace and Secret references; the Secret itself is created only by the command above. Check the rollout, then confirm the public endpoints:

```sh
curl -fsS https://academy.klever.lol/healthz
curl -fsS https://academy.klever.lol/api/library >/dev/null
```

Catalog updates continue to ship through `main`. The CI image push changes the `:main` digest and the updater rolls the deployment on its next run; no manual `kubectl` step is needed after bootstrap.
