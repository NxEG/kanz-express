#!/bin/bash
# push kanz-express main using the deploy token helper
set -e
cd /tmp/kanz
V=/home/sandbox/.vault/github-deploy-token-ahmedashour3020-c274b9
git -c credential.helper="!f(){ echo username=ahmedashour3020; echo password=\$(cat $V/password); };f" push https://github.com/NxEG/kanz-express.git main
