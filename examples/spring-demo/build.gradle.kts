plugins {
    java
    id("org.springframework.boot") version "3.4.5"
    id("io.spring.dependency-management") version "1.1.7"
}

group = "com.example"
version = "0.0.1"

java { toolchain { languageVersion = JavaLanguageVersion.of(21) } }

repositories { mavenCentral() }

dependencies {
    implementation("org.springframework.boot:spring-boot-starter-web")
    implementation("org.springframework.boot:spring-boot-starter-validation")
    implementation("org.springdoc:springdoc-openapi-starter-webmvc-api:2.8.6")
    testImplementation("org.springframework.boot:spring-boot-starter-test")
}

tasks.test { useJUnitPlatform() }

// api-studio.html loads the bundle built in this repository (npm run build), so the demo needs no CDN.
val studioBundle = rootProject.projectDir.resolve("../../dist")
val copyStudio by tasks.registering(Copy::class) {
    from(studioBundle) { include("openapi-studio.standalone.js", "openapi-studio.mermaid.js", "favicon.svg", "favicon-32.png") }
    into(layout.buildDirectory.dir("generated/studio/static"))
}
sourceSets.main { resources.srcDir(layout.buildDirectory.dir("generated/studio")) }
tasks.processResources { dependsOn(copyStudio) }
