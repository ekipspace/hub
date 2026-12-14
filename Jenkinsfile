pipeline {
  agent any

  environment {
    IMAGE_NAME = "poc-hub"
    REGISTRY   = "${DOCKER_REGISTRY}"        // Jenkins credential/global var
    K8S_NS     = "poc"
  }

  stages {
    stage("Build plugin frontends") {
      steps {
        sh "node scripts/build-plugins.js --force"
      }
    }

    stage("Docker build") {
      steps {
        // SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY Jenkins ortamında tanımlıysa image'a geçer
        // (Gamehub canlı modda derlenir); tanımlı değilse docker bu argümanları yok sayar.
        sh "docker build --build-arg SUPABASE_URL --build-arg SUPABASE_PUBLISHABLE_KEY -t $REGISTRY/$IMAGE_NAME:${env.BUILD_NUMBER} ."
      }
    }

    stage("Push image") {
      steps {
        sh "docker push $REGISTRY/$IMAGE_NAME:${env.BUILD_NUMBER}"
      }
    }

    stage("Deploy to k8s") {
      steps {
        sh """
          sed 's|IMAGE_PLACEHOLDER|$REGISTRY/$IMAGE_NAME:${env.BUILD_NUMBER}|g' \
            k8s/deployment.yaml | kubectl apply -n $K8S_NS -f -
          kubectl rollout status deployment/poc-hub -n $K8S_NS --timeout=180s
        """
      }
    }
  }

  post {
    always {
      sh "docker image prune -f || true"
    }
    failure {
      echo "Pipeline failed — önce 'Build plugin frontends' adımının logunu kontrol et."
    }
  }
}
