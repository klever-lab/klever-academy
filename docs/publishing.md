# Publishing

Edit the [learning data](learning-data.md) in the checkout or through GitHub. Commit the content update and follow the repository's [validation and batching rules](../AGENTS.md#rules) when publishing through `main`.

## Continuous integration

The **CI** workflow runs on pushes, pull requests, and manual dispatches. It installs the locked dependencies, validates the catalog, builds the frontend, runs the Node server tests, installs Chromium, and runs the Playwright suite against the real Node + SQLite server. [CI workflow](../.github/workflows/ci.yml)

On `main` and manual dispatches, a second job builds the image and pushes it to `ghcr.io/klever-lab/klever-academy` as `:main` and `:sha-<commit>`. Before pushing, it starts the image as UID `10001` with a read-only root filesystem, all capabilities dropped, `no-new-privileges`, and only `/tmp` and `/var/lib/klever-academy` writable. The smoke test requests `/healthz` and `/api/library`; any failure stops publication.

Set the GHCR package visibility to public once after the first push. The Guaranine manifests and updater pull it anonymously.

## Guaranine

The [Kubernetes manifests](../kubernetes/) target the Guaranine K3s cluster on Kairos/Hadron:

- `namespace.yaml` creates `klever-academy` with Pod Security `restricted` for enforce, audit, and warn.
- `storage-and-network.yaml` creates the `1Gi` `openebs-hostpath` `ReadWriteOnce` volume, the Tailscale Funnel `serve.json` ConfigMap, default-deny networking, and the app's DNS and HTTPS allow rules.
- `deployment.yaml` runs one app replica with `strategy: Recreate`, a read-only root filesystem, dropped capabilities, and no service-account token. Its `tailscale/tailscale` sidecar uses userspace networking, `TS_HOSTNAME=klever-academy`, and the `authkey` in the `klever-academy-tailnet` Secret. Funnel proxies public HTTPS `443` to `http://127.0.0.1:8080`.
- `updater.yaml` installs a namespace-scoped updater `CronJob`. Every five minutes it reads the `:main` digest from GHCR and patches `deployment/klever-academy` to that digest when it changes. Its Role can only `get` and `patch` that deployment.

The public address is the Funnel hostname `https://klever-academy.<tailnet>.ts.net/`, where `<tailnet>` is the tailnet DNS name in the Tailscale admin console. The tailnet policy must grant Funnel to the node tag used by the auth key.

### One-time operator bootstrap

Headless workers and CI cannot apply manifests: they have no cluster kubeconfig or Tailscale secret. Run this once from the operator machine connected to the tailnet. Create a preauthorized, reusable auth key for a tag allowed to use Funnel.

```sh
kubectl apply -f kubernetes/namespace.yaml
read -rsp 'Tailscale auth key: ' TS_AUTHKEY; echo
kubectl -n klever-academy create secret generic klever-academy-tailnet \
  --from-literal=authkey="$TS_AUTHKEY"
unset TS_AUTHKEY
kubectl apply -f kubernetes/
kubectl -n klever-academy rollout status deployment/klever-academy
```

`kubectl apply -f kubernetes/` also reapplies the namespace and secret references; the Secret itself is created only by the command above. Check the rollout, then open the Funnel URL and confirm `/healthz` returns `{"ok":true}` and `/api/library` returns the catalog.

Catalog updates continue to ship through `main`. The CI image push changes the `:main` digest and the updater rolls the deployment on its next run; no manual `kubectl` step is needed after bootstrap.
